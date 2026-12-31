import { asset, saveFile, titleFile, type Twin } from "./types"

export type ExportKind = "glb" | "ply" | "json" | "png"
export function metadata(p: Twin) {
  return {
    format: "TwinSpace/1",
    name: p.name,
    category: p.category,
    created: p.created || null,
    source: p.sample
      ? "Authored sample"
      : p.result?.mode === "multi"
        ? "Multi-view reconstruction"
        : "Single-view depth estimate",
    units: p.studio.scale ? "metres" : "relative",
    metresPerModelUnit: p.studio.scale,
    axes: "Y up. All annotation anchors, bounds and camera positions are in original model units.",
    accuracy: "Estimates for visualization. Check on site before using dimensions.",
    studio: p.studio,
    photos: p.photos,
    result: p.result,
  }
}

// glTF permits application metadata in node.extras. Preserve the geometry,
// image buffers and byte offsets while inserting the calibrated root transform.
export function glbExport(bytes: ArrayBuffer, p: Twin) {
  const header = new DataView(bytes)
  if (header.getUint32(0, true) !== 0x46546c67 || header.getUint32(4, true) !== 2)
    throw new Error("Invalid GLB file")
  const oldSize = header.getUint32(12, true)
  const data = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 20, oldSize)))
  const node = data.nodes[0]
  const scale = p.studio.scale ?? 1
  node.scale = [scale, scale, scale]
  node.name = p.name
  node.extras = { ...node.extras, units: p.studio.scale ? "metres" : "relative", twinspace: metadata(p) }
  const json = new TextEncoder().encode(JSON.stringify(data))
  const padded = Math.ceil(json.byteLength / 4) * 4
  const body = new Uint8Array(padded).fill(32)
  body.set(json)
  header.setUint32(8, bytes.byteLength - oldSize + padded, true)
  header.setUint32(12, padded, true)
  return new Blob([bytes.slice(0, 20), body, bytes.slice(20 + oldSize)], { type: "model/gltf-binary" })
}

export function plyExport(bytes: ArrayBuffer, p: Twin) {
  const data = new DataView(bytes)
  const header = new TextDecoder().decode(new Uint8Array(bytes, 0, Math.min(512, bytes.byteLength)))
  const offset = header.indexOf("end_header\n") + 11
  if (offset < 11 || (bytes.byteLength - offset) % 15 !== 0) throw new Error("Invalid PLY file")
  const scale = p.studio.scale
  if (scale) {
    for (let i = offset; i < bytes.byteLength; i += 15) {
      for (let c = 0; c < 12; c += 4) data.setFloat32(i + c, data.getFloat32(i + c, true) * scale, true)
    }
  }
  return new Blob([bytes], { type: "application/octet-stream" })
}

export async function exportProject(p: Twin, kind: ExportKind, snapshot: () => Promise<Blob>) {
  let blob: Blob
  if (kind === "png") blob = await snapshot()
  else if (kind === "json")
    blob = new Blob([JSON.stringify(metadata(p), null, 2)], { type: "application/json" })
  else {
    const response = await fetch(asset(p, kind === "glb" ? "model.glb" : "cloud.ply"))
    if (!response.ok) throw new Error("File unavailable. Refresh the project and try again.")
    const bytes = await response.arrayBuffer()
    blob = kind === "glb" ? glbExport(bytes, p) : plyExport(bytes, p)
  }
  saveFile(blob, titleFile(p) + "." + kind)
}
