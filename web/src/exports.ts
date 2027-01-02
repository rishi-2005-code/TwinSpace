import type { Shift } from "./operations/shifts"
import { metadata } from "./metadata"
export { metadata } from "./metadata"
import { api } from "./api"
import { asset, saveFile, titleFile, type Twin } from "./types"

export type ExportKind = "glb" | "ply" | "json" | "png" | "twinspace" | "ifc"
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

async function exportBIM(twin: Twin, bytes: ArrayBuffer) {
  if (!twin.studio.scale) throw new Error("Set the model scale before exporting IFC.")
  const worker = new Worker(new URL("./operations/ifc.worker.ts", import.meta.url), { type: "module" })
  try {
    return await new Promise<Blob>((resolve, reject) => {
      worker.onerror = () =>
        reject(new Error("The IFC export could not finish. Try a device with more memory."))
      worker.onmessage = ({ data }) => (data.blob ? resolve(data.blob) : reject(new Error(data.error)))
      worker.postMessage({ twin, bytes }, [bytes])
    })
  } finally {
    worker.terminate()
  }
}

export async function exportProject(p: Twin, kind: ExportKind, snapshot: () => Promise<Blob>) {
  let blob: Blob
  if (kind === "twinspace") {
    const { createArchive } = await import("./backup/format")
    const first = await api.shifts(p.id)
    const entries: Shift[] = [...first.items]
    const changed = "Shifts changed while exporting. Refresh and retry."
    let cursor = first.before
    while (cursor !== null) {
      const page = await api.shifts(p.id, cursor)
      if (page.version !== first.version || (page.before !== null && page.before >= cursor))
        throw new Error(changed)
      entries.push(...page.items)
      cursor = page.before
    }
    if (entries.length !== first.total) throw new Error(changed)
    blob = await createArchive(p, await api.sensors(p.id, true), entries)
    if ((await api.shifts(p.id)).version !== first.version) throw new Error(changed)
    const current = await api.get(p.id)
    if (current.revision !== p.revision)
      throw new Error("This twin changed while exporting. Reopen it and retry.")
  } else if (kind === "png") blob = await snapshot()
  else if (kind === "json")
    blob = new Blob([JSON.stringify(metadata(p), null, 2)], { type: "application/json" })
  else {
    const response = await fetch(asset(p, kind === "ply" ? "cloud.ply" : "model.glb"))
    if (!response.ok) throw new Error("File unavailable. Refresh the project and try again.")
    const bytes = await response.arrayBuffer()
    blob =
      kind === "ifc"
        ? await exportBIM(p, bytes)
        : kind === "glb"
          ? glbExport(bytes, p)
          : plyExport(bytes, p)
  }
  saveFile(blob, titleFile(p) + "." + kind)
}
