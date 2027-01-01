import * as ort from "onnxruntime-web/wasm"
import { clamp, fetchBinary, percentile, type Mesh, type Progress } from "./common.ts"

const expected = "fcf51f1b230362b28690bb9d1809bf0431f29cad20534e3f589bd7285547f20d"

export async function openDepth(report: Progress, at: number) {
  report(at, "Loading depth model · 27 MB")
  ort.env.wasm.numThreads = 1
  ort.env.wasm.proxy = false
  ort.env.logLevel = "error"
  const weights = await Promise.all(
    [0, 1, 2, 3].map((i) => fetchBinary("/engine/depth-v2-q8-" + i + ".bin")),
  )
  const data = await new Blob(weights).arrayBuffer()
  const hash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", data)), (v) =>
    v.toString(16).padStart(2, "0"),
  ).join("")
  if (hash !== expected)
    throw new Error("The depth model did not download correctly. Reload TwinSpace and try again.")
  return ort.InferenceSession.create(new Uint8Array(data), {
    executionProviders: ["wasm"],
    graphOptimizationLevel: "all",
  })
}

export type Depth = Awaited<ReturnType<typeof openDepth>>
export type DepthImage = { width: number; height: number; rgba: Uint8ClampedArray; pred: Float32Array }

export async function infer(model: Depth, image: Blob, edge: number): Promise<DepthImage> {
  const bitmap = await createImageBitmap(image)
  const scale = edge / Math.max(bitmap.width, bitmap.height)
  const width = Math.max(56, 14 * Math.round((bitmap.width * scale) / 14)),
    height = Math.max(56, 14 * Math.round((bitmap.height * scale) / 14))
  const ctx = new OffscreenCanvas(width, height).getContext("2d", { willReadFrequently: true })!
  ctx.imageSmoothingQuality = "high"
  ctx.drawImage(bitmap, 0, 0, width, height)
  bitmap.close()
  const rgba = ctx.getImageData(0, 0, width, height).data
  const n = width * height
  const pixels = new Float32Array(3 * n)
  for (let i = 0; i < n; i++) {
    pixels[i] = (rgba[4 * i] / 255 - 0.485) / 0.229
    pixels[n + i] = (rgba[4 * i + 1] / 255 - 0.456) / 0.224
    pixels[2 * n + i] = (rgba[4 * i + 2] / 255 - 0.406) / 0.225
  }
  const input = new ort.Tensor("float32", pixels, [1, 3, height, width])
  const output = await model.run({ pixel_values: input })
  const tensor = output[model.outputNames[0]]
  const pred = new Float32Array(tensor.data as Float32Array)
  tensor.dispose()
  input.dispose()
  if (pred.length !== n || !pred.every(Number.isFinite))
    throw new Error("Depth could not be estimated for this photo. Try a different angle.")
  return { width, height, rgba, pred }
}

// Remove a connected far, bright region touching the top edge, leaving interior
// walls intact. The geometry is cut at large changes in depth to avoid curtains.
function skyMask(w: number, h: number, pixels: Uint8ClampedArray, d: Float32Array) {
  const marked = new Uint8Array(w * h)
  const queue = new Int32Array(w * h)
  let next = 0,
    first = 0
  function visit(i: number) {
    if (marked[i] || d[i] > 0.14) return
    const r = pixels[4 * i],
      g = pixels[4 * i + 1],
      b = pixels[4 * i + 2]
    if ((b > 185 && g > 165 && r > 150 && b >= r - 12) || (b > 145 && b - r > 38 && b > g)) {
      queue[next++] = i
      marked[i] = 1
    }
  }
  for (let i = 0; i < w; i++) visit(i)
  if (next < 0.13 * w) {
    marked.fill(0)
    return marked
  }
  while (first < next) {
    const i = queue[first++]
    if (i >= w) visit(i - w)
    if (i < marked.length - w) visit(i + w)
    if (i % w > 0) visit(i - 1)
    if (i % w < w - 1) visit(i + 1)
  }
  if (next < w * h * 0.012 || next > w * h * 0.55) marked.fill(0)
  return marked
}

export async function single(model: Depth, image: Blob, report: Progress): Promise<Mesh> {
  report(57, "Estimating the visible surface")
  const { width: w, height: h, rgba, pred } = await infer(model, image, 448)
  const sorted = Array.from(pred).sort((a, b) => a - b)
  const lo = percentile(sorted, 0.01),
    hi = percentile(sorted, 0.99)
  const n = w * h
  for (let i = 0; i < n; i++) pred[i] = clamp((pred[i] - lo) / Math.max(0.05, hi - lo), -0.03, 1.1)
  const sky = skyMask(w, h, rgba, pred)
  const xyz: number[] = [],
    rgb: number[] = [],
    indices: number[] = [],
    uv: number[] = []
  const map = new Int32Array(n).fill(-1)
  const focal = 0.88 * Math.max(w, h)
  report(82, "Creating textured geometry")
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x
      if (sky[i]) continue
      const z = 1 / (0.75 + 0.58 * pred[i])
      map[i] = xyz.length / 3
      xyz.push((z * (x - (w - 1) * 0.5)) / focal, (-z * (y - (h - 1) * 0.5)) / focal, -z)
      rgb.push(rgba[4 * i], rgba[4 * i + 1], rgba[4 * i + 2])
      uv.push((x + 0.5) / w, (y + 0.5) / h)
    }
  const tri = (i: number, j: number, k: number) => {
    const a = map[i],
      b = map[j],
      c = map[k]
    if (a < 0 || b < 0 || c < 0) return
    const za = -xyz[3 * a + 2],
      zb = -xyz[3 * b + 2],
      zc = -xyz[3 * c + 2]
    if (Math.max(za, zb, zc) - Math.min(za, zb, zc) < 0.021 * (za + zb + zc)) indices.push(a, b, c)
  }
  for (let i = 0; i < n - w; i++)
    if (i % w !== w - 1) {
      tri(i, i + w, i + 1)
      tri(i + 1, i + w, i + w + 1)
    }
  if (indices.length < 12) throw new Error("No visible surface was found. Try a clearer photo.")
  const vertices = Uint32Array.from({ length: xyz.length / 3 }, (_, i) => i)
  return {
    xyz: new Float32Array(xyz),
    rgb: new Uint8Array(rgb),
    tracks: 0,
    error: null,
    poses: [
      {
        id: 0,
        position: [0, 0, 0],
        direction: [0, 0, -1],
        up: [0, 1, 0],
        aspect: w / h,
        fov: (360 / Math.PI) * Math.atan(h / (2 * focal)),
      },
    ],
    surfaces: [
      { texture: image, id: 0, indices: new Uint32Array(indices), vertices, uv: new Float32Array(uv) },
    ],
  }
}
