import type { Features, PairMatches, Reconstruction } from "colmap-wasm"
import { readPhoto, fetchBinary, type Progress } from "./common.ts"

// Select the more distinctive SIFT features and bound the per-pair cost even
// on brick, leaves, fences and other regions with thousands of small corners.
function strongest(source: Features, limit: number): Features {
  if (source.count <= limit) return source
  const key = source.keypoints
  const sizes = Array.from({ length: source.count }, (_, i) => {
    const a = i * 6 + 2
    return Math.abs(key[a] * key[a + 3] - key[a + 1] * key[a + 2])
  })
  const sorted = Array.from(sizes.keys()).sort((a, b) => sizes[b] - sizes[a])
  const keypoints = new Float32Array(limit * 6),
    descriptors = new Uint8Array(limit * 128),
    colors = new Uint8Array(limit * 3)
  for (let i = 0; i < limit; i++) {
    const k = sorted[i]
    keypoints.set(key.subarray(6 * k, 6 * k + 6), 6 * i)
    descriptors.set(source.descriptors.subarray(128 * k, 128 * k + 128), 128 * i)
    colors.set(source.colors.subarray(3 * k, 3 * k + 3), 3 * i)
  }
  return { width: source.width, height: source.height, count: limit, keypoints, descriptors, colors }
}
interface Matcher extends WebAssembly.Exports {
  memory: WebAssembly.Memory
  input: (side: number) => number
  output: () => number
  match: (n: number, m: number) => number
}
async function match(source: Features[], pairs: [number, number][], report: Progress) {
  const { instance } = await WebAssembly.instantiate(await fetchBinary("/engine/match.wasm"))
  const api = instance.exports as Matcher
  const memory = new Uint8Array(api.memory.buffer)
  const matches: PairMatches[] = []
  let prev = -1
  for (let i = 0; i < pairs.length; i++) {
    const [a, b] = pairs[i]
    if (prev !== a) memory.set(source[a].descriptors, api.input(0))
    prev = a
    memory.set(source[b].descriptors, api.input(1))
    const n = api.match(source[a].count, source[b].count)
    if (n >= 12) {
      const data = new Uint32Array(api.memory.buffer, api.output(), 2 * n)
      const ia = new Uint32Array(n),
        ib = new Uint32Array(n)
      for (let k = 0; k < n; k++) {
        ia[k] = data[2 * k]
        ib[k] = data[2 * k + 1]
      }
      matches.push({ a, b, ia, ib })
    }
    if (i % 4 === 0 || i === pairs.length - 1)
      report(
        20 + Math.round((17 * (i + 1)) / pairs.length),
        `Matching views · ${i + 1} of ${pairs.length}`,
      )
  }
  return matches
}

export async function align(
  images: Blob[],
  report: Progress,
): Promise<{ scene: Reconstruction; photos: Blob[] } | null> {
  if (images.length < 2) return null
  const enginePath = "/engine/sfm/dist/index.js"
  const sfm: typeof import("colmap-wasm") = await import(/* @vite-ignore */ enginePath)
  report(3, "Preparing camera views")
  const first = await createImageBitmap(images[0])
  const scale = Math.min(1, 1024 / Math.max(first.width, first.height))
  const w = Math.round(first.width * scale),
    h = Math.round(first.height * scale)
  first.close()
  const photos: Blob[] = []
  for (let i = 0; i < images.length; i++) {
    const { canvas } = await readPhoto(images[i], w, h)
    photos.push(await canvas.convertToBlob({ type: "image/jpeg", quality: 0.96 }))
    canvas.width = canvas.height = 1
  }
  const names = images.map((_, i) => String(i).padStart(3, "0") + ".jpg")
  const n = photos.length
  const cores = navigator.hardwareConcurrency || 2
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 4
  const features = await sfm.extractFeatures(
    photos.map((data, i) => ({ name: names[i], data })),
    {
      workers: memory < 4 ? 1 : Math.min(3, Math.max(1, Math.floor(cores / 2))),
      onProgress: (done, total) =>
        report(5 + Math.floor((15 * done) / total), `Finding landmarks · ${done} of ${total}`),
    },
  )
  const limit = n > 38 ? 1450 : n > 12 ? 1950 : 2450
  for (let i = 0; i < n; i++) features[i] = strongest(features[i], limit)
  const pairs =
    n <= 12
      ? sfm.exhaustivePairs(n)
      : sfm.sequentialPairs(n, { window: n <= 26 ? 5 : 4, loop: true, jumps: [] })
  const matches = await match(features, pairs, report)
  if (!matches.length) return null
  report(38, "Solving camera positions")
  let scene: Reconstruction
  try {
    scene = await sfm.reconstruct(names, features, matches, { seed: 13 })
  } catch (error) {
    console.warn("The camera solver did not converge.", error)
    return null
  }
  if (
    !(scene.camera.focal > w * 0.12 && scene.camera.focal < Math.max(w, h) * 9) ||
    scene.points.length < 30 ||
    scene.images.filter((i) => i.registered).length < 2
  )
    return null
  return { scene, photos }
}
