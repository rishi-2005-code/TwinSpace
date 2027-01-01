import type { Result } from "../types"
import { check } from "./schema"

const invalid = "The geometry is damaged or is not a self-contained TwinSpace model."
function requireValid(ok: unknown): asserts ok {
  check(ok, invalid)
}

// Only accept an exact match to one of our two writers, including nested
// objects. This also rejects external URI references, optional glTF extensions,
// sparse accessors, arbitrary transforms and extra children before Three.js runs.
function same(actual: unknown, expected: unknown) {
  if (actual === expected) return
  requireValid(
    expected !== null && typeof expected === "object" && actual !== null && typeof actual === "object",
  )
  requireValid(
    Array.isArray(actual) === Array.isArray(expected) &&
      Object.keys(actual).length === Object.keys(expected).length,
  )
  for (const [k, v] of Object.entries(expected)) {
    requireValid(Object.hasOwn(actual, k))
    same((actual as Record<string, unknown>)[k], v)
  }
}

// Read dimensions before handing the bytes to an image decoder. The browser
// and server encoders generate 8-bit baseline or progressive JPEG.
export function jpegSize(bytes: Uint8Array) {
  const bad = "The backup contains an invalid or oversized JPEG."
  check(bytes[0] === 255 && bytes[1] === 216 && bytes.at(-2) === 255 && bytes.at(-1) === 217, bad)
  let p = 2
  while (p + 8 < bytes.length) {
    check(bytes[p++] === 255, bad)
    while (bytes[p] === 255) p++
    const marker = bytes[p++],
      length = bytes[p] * 256 + bytes[p + 1]
    check(length >= 2 && p + length <= bytes.length && marker !== 218, bad)
    if (marker === 192 || marker === 193 || marker === 194) {
      check(length >= 8 && bytes[p + 2] === 8, bad)
      const width = bytes[p + 5] * 256 + bytes[p + 6],
        height = bytes[p + 3] * 256 + bytes[p + 4]
      check(width > 0 && width <= 2048 && height > 0 && height <= 2048, bad)
      return { width, height }
    }
    p += length
  }
  throw new Error(bad)
}

export async function verifyGLB(blob: Blob, result: Result) {
  const data = await blob.arrayBuffer()
  requireValid(blob.size === result.size && blob.size >= 28 && blob.size % 4 === 0)
  const [magic, version, size, jsonSize, tag] = new Uint32Array(data, 0, 5)
  requireValid(
    magic === 0x46546c67 &&
      version === 2 &&
      size === blob.size &&
      tag === 0x4e4f534a &&
      jsonSize % 4 === 0 &&
      jsonSize <= 1024 * 1024 &&
      jsonSize + 28 < size,
  )
  const start = 28 + jsonSize
  const [length, kind] = new Uint32Array(data, start - 8, 2)
  requireValid(length === size - start && kind === 0x004e4942)
  const doc = JSON.parse(
    new TextDecoder("utf-8", { fatal: true }).decode(new Uint8Array(data, 20, jsonSize)),
  )
  const n = doc?.materials?.length
  requireValid(
    Array.isArray(doc?.materials) &&
      Array.isArray(doc?.bufferViews) &&
      n > 0 &&
      n <= 80 &&
      doc.bufferViews.length === 4 * n,
  )
  let offset = 0,
    faces = 0,
    pixels = 0
  const bufferViews: object[] = [],
    accessors: object[] = [],
    images: object[] = [],
    textures: object[] = [],
    materials: object[] = [],
    primitives: object[] = []
  function view(target?: number) {
    const byteLength = doc.bufferViews[bufferViews.length]?.byteLength
    requireValid(Number.isSafeInteger(byteLength) && byteLength > 0 && byteLength <= length - offset)
    const byteOffset = offset
    offset += Math.ceil(byteLength / 4) * 4
    const index =
      bufferViews.push({ buffer: 0, byteOffset, byteLength, ...(target ? { target } : {}) }) - 1
    return { index, byteLength, at: start + byteOffset }
  }
  for (let i = 0; i < n; i++) {
    const positions = view(34962)
    const count = positions.byteLength / 12
    requireValid(Number.isInteger(count) && count > 2)
    const xyz = new Float32Array(data, positions.at, count * 3)
    const min = [Infinity, Infinity, Infinity],
      max = [-Infinity, -Infinity, -Infinity]
    for (let j = 0; j < xyz.length; j++) {
      const k = j % 3,
        f = xyz[j]
      requireValid(Math.abs(f) <= 100)
      min[k] = Math.min(min[k], f)
      max[k] = Math.max(max[k], f)
    }
    const POSITION =
      accessors.push({
        bufferView: positions.index,
        componentType: 5126,
        count,
        type: "VEC3",
        min,
        max,
      }) - 1
    const uv = view(34962)
    requireValid(uv.byteLength === count * 8)
    const coords = new Float32Array(data, uv.at, 2 * count)
    for (let j = 0; j < coords.length; j++) requireValid(Math.abs(coords[j]) <= 100)
    const TEXCOORD_0 =
      accessors.push({ bufferView: uv.index, componentType: 5126, count, type: "VEC2" }) - 1
    const texture = view()
    const { width, height } = jpegSize(new Uint8Array(data, texture.at, texture.byteLength))
    pixels += width * height
    requireValid(pixels <= 128e6)
    images.push({ bufferView: texture.index, mimeType: "image/jpeg" })
    textures.push({ sampler: 0, source: i })
    const name = doc.materials[i]?.name
    requireValid(typeof name === "string" && /^(Photo [1-9]\d?|Estimated visible surface)$/.test(name))
    materials.push({
      name,
      doubleSided: true,
      extensions: { KHR_materials_unlit: {} },
      pbrMetallicRoughness: { metallicFactor: 0, roughnessFactor: 1, baseColorTexture: { index: i } },
    })
    const triangles = view(34963)
    requireValid(triangles.byteLength % 12 === 0)
    const ids = new Uint32Array(data, triangles.at, triangles.byteLength / 4)
    for (let j = 0; j < ids.length; j++) requireValid(ids[j] < count)
    faces += ids.length / 3
    const indices =
      accessors.push({
        bufferView: triangles.index,
        componentType: 5125,
        count: ids.length,
        type: "SCALAR",
      }) - 1
    primitives.push({ attributes: { POSITION, TEXCOORD_0 }, indices, material: i })
  }
  requireValid(faces === result.faces && offset === length)
  same(doc, {
    asset: { version: "2.0", generator: "TwinSpace" },
    extensionsUsed: ["KHR_materials_unlit"],
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, name: "TwinSpace", extras: { reconstruction: result.mode, units: "relative" } }],
    meshes: [{ primitives }],
    bufferViews,
    accessors,
    images,
    textures,
    materials,
    samplers: [{ wrapS: 33071, wrapT: 33071 }],
    buffers: [{ byteLength: length }],
  })
}

export async function verifyPLY(blob: Blob, result: Result) {
  const header = [
    "ply",
    "format binary_little_endian 1.0",
    "element vertex " + result.points,
    "property float x",
    "property float y",
    "property float z",
    "property uchar red",
    "property uchar green",
    "property uchar blue",
    "end_header",
    "",
  ].join("\n")
  requireValid(
    blob.size === header.length + 15 * result.points &&
      (await blob.slice(0, header.length).text()) === header,
  )
  const data = new DataView(await blob.arrayBuffer())
  const lo = [Infinity, Infinity, Infinity],
    hi = [-Infinity, -Infinity, -Infinity]
  for (let i = header.length; i < blob.size; i += 15)
    for (let k = 0; k < 3; k++) {
      const p = data.getFloat32(i + k * 4, true)
      requireValid(Math.abs(p) <= 100)
      lo[k] = Math.min(p, lo[k])
      hi[k] = Math.max(p, hi[k])
    }
  for (let k = 0; k < 3; k++)
    requireValid(
      Math.abs(result.bounds[0][k] - lo[k]) < 1e-4 && Math.abs(result.bounds[1][k] - hi[k]) < 1e-4,
    )
}
