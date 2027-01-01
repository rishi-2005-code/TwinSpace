import type { Vec } from "../types.ts"
import { add, sub, mul, type Mesh, type Build } from "./common.ts"

function bounds(xyz: Float32Array | Uint32Array): [Vec, Vec] {
  const lo: Vec = [Infinity, Infinity, Infinity],
    hi: Vec = [-Infinity, -Infinity, -Infinity]
  for (let i = 0; i < xyz.length; i++) {
    const axis = i % 3,
      v = xyz[i]
    if (!Number.isFinite(v))
      throw new Error("The reconstructed geometry is invalid. Try clearer photos.")
    if (v < lo[axis]) lo[axis] = v
    if (v > hi[axis]) hi[axis] = v
  }
  return [lo, hi]
}

function pointCloud(xyz: Float32Array, rgb: Uint8Array) {
  const header = [
    "ply",
    "format binary_little_endian 1.0",
    "element vertex " + xyz.length / 3,
    "property float x",
    "property float y",
    "property float z",
    "property uchar red",
    "property uchar green",
    "property uchar blue",
    "end_header",
    "",
  ].join("\n")
  const output = new Uint8Array(xyz.length * 5),
    view = new DataView(output.buffer)
  for (let i = 0; i < xyz.length; i += 3)
    for (let k = 0; k < 3; k++) {
      view.setFloat32(5 * i + 4 * k, xyz[i + k], true)
      output[5 * i + 12 + k] = rgb[i + k]
    }
  return new Blob([header, output], { type: "application/octet-stream" })
}

function texturedModel(mesh: Mesh, reconstruction: string) {
  const parts: BlobPart[] = []
  const bufferViews: object[] = [],
    accessors: object[] = [],
    images: object[] = [],
    textures: object[] = [],
    materials: object[] = [],
    primitives: object[] = []
  let size = 0
  function append(data: Blob, target?: number) {
    const offset = size
    parts.push(data)
    size += data.size
    if (size % 4) {
      const pad = 4 - (size % 4)
      parts.push(new Uint8Array(pad))
      size += pad
    }
    return bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: data.size, target }) - 1
  }
  function array(values: Float32Array | Uint32Array, kind: "VEC3" | "VEC2" | "SCALAR") {
    const scalar = kind === "SCALAR"
    const [min, max] = kind === "VEC3" ? bounds(values) : []
    const view = append(
      new Blob([new Uint8Array(new Uint8Array(values.buffer, values.byteOffset, values.byteLength))]),
      scalar ? 34963 : 34962,
    )
    return (
      accessors.push({
        bufferView: view,
        componentType: scalar ? 5125 : 5126,
        count: values.length / (scalar ? 1 : kind === "VEC3" ? 3 : 2),
        type: kind,
        min,
        max,
      }) - 1
    )
  }
  for (const s of mesh.surfaces) {
    const coords = new Float32Array(3 * s.vertices.length)
    for (let i = 0; i < s.vertices.length; i++)
      for (let k = 0; k < 3; k++) coords[3 * i + k] = mesh.xyz[3 * s.vertices[i] + k]
    const attributes = { POSITION: array(coords, "VEC3"), TEXCOORD_0: array(s.uv, "VEC2") }
    const source = images.push({ bufferView: append(s.texture), mimeType: "image/jpeg" }) - 1
    const index = textures.push({ sampler: 0, source }) - 1
    const material =
      materials.push({
        name: "Photo " + (s.id + 1),
        doubleSided: true,
        extensions: { KHR_materials_unlit: {} },
        pbrMetallicRoughness: { metallicFactor: 0, roughnessFactor: 1, baseColorTexture: { index } },
      }) - 1
    primitives.push({ attributes, indices: array(s.indices, "SCALAR"), material })
  }
  const json = new TextEncoder().encode(
    JSON.stringify({
      asset: { version: "2.0", generator: "TwinSpace" },
      extensionsUsed: ["KHR_materials_unlit"],
      scene: 0,
      scenes: [{ nodes: [0] }],
      nodes: [{ mesh: 0, name: "TwinSpace", extras: { reconstruction, units: "relative" } }],
      meshes: [{ primitives }],
      bufferViews,
      accessors,
      images,
      textures,
      materials,
      samplers: [{ wrapS: 33071, wrapT: 33071 }],
      buffers: [{ byteLength: size }],
    }),
  )
  const padded = new Uint8Array(Math.ceil(json.byteLength / 4) * 4).fill(32)
  padded.set(json)
  const head = new Uint32Array([0x46546c67, 2, 28 + padded.length + size, padded.length, 0x4e4f534a])
  const binary = new Uint32Array([size, 0x004e4942])
  return new Blob([head, padded, binary, ...parts], { type: "model/gltf-binary" })
}

// Model, camera poses, point cloud and editor tools all share the same Y-up
// frame. Scale remains relative until calibrated with a known dimension.
export function pack(mesh: Mesh, note: string | null, start: number): Build {
  const { xyz, rgb, poses, tracks, error, surfaces } = mesh
  if (!xyz.length || !surfaces.length) throw new Error("No visible surfaces. Please try another photo.")
  const [lo, hi] = bounds(xyz)
  const center = mul(add(lo, hi), 0.5),
    scale = 10 / Math.max(1e-6, ...sub(hi, lo))
  for (let i = 0; i < xyz.length; i++) xyz[i] = (xyz[i] - center[i % 3]) * scale
  const cameras = poses.map((p) => ({ ...p, position: mul(sub(p.position, center), scale) }))
  const mode = tracks ? "multi" : "depth"
  const glb = texturedModel(mesh, mode)
  const ply = pointCloud(xyz, rgb)
  const faces = surfaces.reduce((n, s) => n + s.indices.length / 3, 0)
  return {
    glb,
    ply,
    result: {
      mode,
      registered: tracks ? poses.length : 0,
      tracks,
      error,
      cameras,
      faces,
      points: xyz.length / 3,
      bounds: bounds(xyz),
      note,
      seconds: Math.round((performance.now() - start) / 100) / 10,
      size: glb.size,
    },
  }
}
