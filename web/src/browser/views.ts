import Delaunator from "delaunator"
import type { Reconstruction } from "colmap-wasm"
import type { Vec, Pose } from "../types.ts"
import { add, sub, mul, unit, cross, dot, norm, percentile, clamp, type Progress } from "./common.ts"
import { infer, type Depth, type DepthImage } from "./depth.ts"

export type Frame = {
  pose: Pose
  right: Vec
  down: Vec
  forward: Vec
  tracks: number[]
  fx: number
  fy: number
  cx: number
  cy: number
}
export type Scene = { frames: Frame[]; landmarks: Vec[]; error: number }
export type View = Frame & {
  texture: Blob
  width: number
  height: number
  depth: Float32Array
  rgba: Uint8ClampedArray
  median: number
}
const ascending = (a: number, b: number) => a - b
const average = (v: Vec[]) => mul(v.reduce(add), 1 / v.length)
const median = (v: number[]) => percentile(v.sort(ascending), 0.5)

export function orient(scene: Reconstruction): Scene | null {
  const { width, height, cx, cy, focal } = scene.camera
  const points = scene.points.filter(
    (p) => p.error <= 3.5 && p.track.length >= 2 && p.xyz.every(Number.isFinite),
  )
  const tracks = scene.images.map(() => [] as number[])
  points.forEach((p, index) => p.track.forEach(([i]) => tracks[i].push(index)))
  const poses = scene.images.flatMap(({ R, t, registered }, id) => {
    if (
      !registered ||
      !R ||
      !t ||
      tracks[id].length < 12 ||
      !R.every(Number.isFinite) ||
      !t.every(Number.isFinite)
    )
      return []
    const x: Vec = [R[0], R[1], R[2]],
      y: Vec = [R[3], R[4], R[5]],
      z: Vec = [R[6], R[7], R[8]]
    return [{ id, x, y, z, center: mul(add(add(mul(x, t[0]), mul(y, t[1])), mul(z, t[2])), -1) }]
  })
  if (poses.length < 2 || points.length < 30) return null
  // The cameras look in +Z with Y down. Rotate the full reconstruction to
  // viewer space together to preserve reprojection. A loop has no mean heading.
  const up = unit(average(poses.map((p) => mul(p.y, -1))))
  let heading = average(poses.map((p) => p.z))
  if (norm(cross(heading, up)) < 0.35) heading = poses[0].z
  let right = unit(cross(heading, up))
  if (norm(right) < 0.99) right = unit(sub(poses[0].x, mul(up, dot(poses[0].x, up))))
  const back = unit(cross(right, up))
  if (norm(back) < 0.99) return null
  const rotate = (p: Vec): Vec => [dot(right, p), dot(up, p), dot(back, p)]
  const frames = poses.map(({ id, x, y, z, center }) => {
    const forward = rotate(z),
      down = rotate(y)
    const pose = {
      id,
      position: rotate(center),
      direction: forward,
      up: mul(down, -1),
      fov: (360 / Math.PI) * Math.atan(height / (2 * focal)),
      aspect: width / height,
    }
    return {
      pose,
      right: rotate(x),
      down,
      forward,
      tracks: tracks[id],
      fx: focal / width,
      fy: focal / height,
      cx: cx / width,
      cy: cy / height,
    }
  })
  return {
    landmarks: points.map((p) => rotate(p.xyz)),
    frames,
    error: points.reduce((sum, p) => sum + p.error, 0) / points.length,
  }
}

// Prefer views that cover previously unseen detail and have distinct baselines.
export function select(scene: Scene, limit = 24) {
  if (scene.frames.length <= limit) return scene.frames
  const pool = scene.frames.slice(),
    chosen: Frame[] = []
  const counts = new Uint8Array(scene.landmarks.length)
  while (chosen.length < limit) {
    let best = -1,
      k = 0
    for (let i = 0; i < pool.length; i++) {
      const f = pool[i]
      const d = Math.min(1, ...chosen.map((c) => norm(sub(c.pose.position, f.pose.position))))
      const value = (0.5 + d) * f.tracks.reduce((s, id) => s + 1 / (1 + counts[id]) ** 2, 0)
      if (value > best) {
        k = i
        best = value
      }
    }
    const [f] = pool.splice(k, 1)
    chosen.push(f)
    f.tracks.forEach((id) => counts[id]++)
  }
  return chosen.sort((a, b) => a.pose.id - b.pose.id)
}

type Observation = { x: number; y: number; p: number; b: number; delta: number }
function robustFit(samples: Observation[], middle: number) {
  let a = 0,
    c = middle,
    spread = Infinity
  for (let k = 0; k < 6; k++) {
    let w = 0,
      x = 0,
      y = 0,
      xx = 0,
      xy = 0
    for (const { p, b } of samples) {
      const weight = 1 / (1 + ((b - a * p - c) / (2 * spread)) ** 2)
      w += weight
      x += p * weight
      y += b * weight
      xx += p * p * weight
      xy += p * b * weight
    }
    const det = w * xx - x * x
    a = det > 1e-10 ? Math.max(0, (xy * w - x * y) / det) : 0
    c = a > 0 ? (y - a * x) / w : middle
    for (const s of samples) s.delta = s.b - a * s.p - c
    spread = Math.max(0.012 * middle, 1.4826 * median(samples.map((s) => Math.abs(s.delta))))
  }
  return { a, c, keep: samples.filter((s) => Math.abs(s.delta) < Math.max(spread * 5, 0.12 * middle)) }
}

// Propagate the nearest observed landmark in two raster passes. Interpolate
// residuals across the Delaunay triangles inside their convex hull.
function residuals(obs: Observation[], w: number, h: number) {
  const count = w * h,
    nearest = new Int32Array(count).fill(-1),
    dist = new Float32Array(count).fill(Infinity)
  for (let j = 0; j < obs.length; j++) {
    const i = Math.round(obs[j].y) * w + Math.round(obs[j].x)
    nearest[i] = j
    dist[i] = 0
  }
  function update(i: number, x: number, y: number, q: number) {
    const j = nearest[q]
    if (j < 0) return
    const v = obs[j],
      d = (x - v.x) ** 2 + (y - v.y) ** 2
    if (d < dist[i]) {
      nearest[i] = j
      dist[i] = d
    }
  }
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x
      if (x) update(i, x, y, i - 1)
      if (y) {
        update(i, x, y, i - w)
        if (x) update(i, x, y, i - w - 1)
        if (x < w - 1) update(i, x, y, i - w + 1)
      }
    }
  const delta = new Float32Array(count),
    inside = new Uint8Array(count)
  for (let y = h - 1; y >= 0; y--)
    for (let x = w - 1; x >= 0; x--) {
      const i = y * w + x
      if (x < w - 1) update(i, x, y, i + 1)
      if (y < h - 1) {
        update(i, x, y, i + w)
        if (x) update(i, x, y, i + w - 1)
        if (x < w - 1) update(i, x, y, i + w + 1)
      }
      delta[i] = obs[nearest[i]]?.delta ?? 0
      dist[i] = Math.sqrt(dist[i]) / Math.max(w, h)
    }
  const tri = Delaunator.from(
    obs,
    (p) => p.x,
    (p) => p.y,
  ).triangles
  for (let i = 0; i < tri.length; i += 3) {
    const a = obs[tri[i]],
      b = obs[tri[i + 1]],
      c = obs[tri[i + 2]]
    const den = (b.y - c.y) * (a.x - c.x) + (c.x - b.x) * (a.y - c.y)
    if (Math.abs(den) < 1e-8) continue
    const x0 = Math.ceil(Math.min(a.x, b.x, c.x)),
      x1 = Math.floor(Math.max(a.x, b.x, c.x))
    const y0 = Math.ceil(Math.min(a.y, b.y, c.y)),
      y1 = Math.floor(Math.max(a.y, b.y, c.y))
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const u = ((b.y - c.y) * (x - c.x) + (c.x - b.x) * (y - c.y)) / den
        const v = ((c.y - a.y) * (x - c.x) + (a.x - c.x) * (y - c.y)) / den
        if (u < 0 || v < 0 || u + v > 1) continue
        inside[y * w + x] = 1
        delta[y * w + x] = u * a.delta + v * b.delta + (1 - u - v) * c.delta
      }
  }
  for (let i = 0; i < count; i++) delta[i] *= Math.exp(-Math.max(0, dist[i] - 0.035) * 13)
  const temp = new Float32Array(count)
  for (let k = 0; k < 4; k++) {
    for (let i = w + 1; i < count - w - 1; i++)
      temp[i] = 0.25 * (delta[i - 1] + 2 * delta[i] + delta[i + 1])
    for (let i = w + 1; i < count - w - 1; i++)
      delta[i] = 0.25 * (temp[i - w] + 2 * temp[i] + temp[i + w])
  }
  return { delta, inside, dist }
}

function maskBackdrop(pixels: Uint8ClampedArray, w: number, h: number, depth: Float32Array) {
  const border: number[] = []
  for (let x = 0; x < w; x++) border.push(x, (h - 1) * w + x)
  for (let y = 1; y < h - 1; y++) border.push(y * w, y * w + w - 1)
  const bg = [0, 1, 2].map((k) => median(border.map((i) => pixels[4 * i + k])))
  const plain = (i: number) =>
    Math.max(
      Math.abs(pixels[4 * i] - bg[0]),
      Math.abs(pixels[4 * i + 1] - bg[1]),
      Math.abs(pixels[4 * i + 2] - bg[2]),
    ) < 14
  if (border.filter(plain).length < 0.65 * border.length) return
  const mask = new Uint8Array(w * h),
    pending = new Uint32Array(w * h)
  let count = 0
  function visit(i: number) {
    if (!mask[i] && plain(i)) {
      mask[i] = 1
      pending[count++] = i
    }
  }
  border.forEach(visit)
  for (let j = 0; j < count; j++) {
    const i = pending[j]
    if (i % w) visit(i - 1)
    if (i % w < w - 1) visit(i + 1)
    if (i >= w) visit(i - w)
    if (i < w * (h - 1)) visit(i + w)
  }
  if (count < 0.12 * w * h || count > 0.8 * w * h) return
  for (let i = w + 1; i < (h - 1) * w - 1; i++)
    if (mask[i] || mask[i - 1] || mask[i + 1] || mask[i - w] || mask[i + w]) depth[i] = 0
}

export function estimate(frame: Frame, landmarks: Vec[], texture: Blob, img: DepthImage): View | null {
  const { width: w, height: h, rgba, pred } = img
  const obs: Observation[] = []
  for (const j of frame.tracks) {
    const p = sub(landmarks[j], frame.pose.position),
      z = dot(p, frame.forward)
    if (z <= 0) continue
    const x = (frame.cx + (frame.fx * dot(p, frame.right)) / z) * w - 0.5
    const y = (frame.cy + (frame.fy * dot(p, frame.down)) / z) * h - 0.5
    if (x < 1 || x >= w - 1 || y < 1 || y >= h - 1) continue
    obs.push({ x, y, p: pred[Math.round(y) * w + Math.round(x)], b: 1 / z, delta: 0 })
  }
  if (obs.length < 12) return null
  const values = obs.map((s) => s.b).sort(ascending)
  const middle = percentile(values, 0.5),
    lo = percentile(values, 0.005),
    hi = percentile(values, 0.995)
  const { a, c, keep } = robustFit(obs, middle)
  if (keep.length < 8) return null
  const { delta, inside, dist } = residuals(keep, w, h)
  const depth = new Float32Array(w * h)
  for (let i = 0; i < depth.length; i++) {
    const inv = pred[i] * a + c + delta[i]
    if (
      inv > 0.68 * lo &&
      inv < 1.4 * hi &&
      dist[i] < (inside[i] ? 0.19 : 0.07) &&
      rgba[4 * i] + rgba[4 * i + 1] + rgba[4 * i + 2] > 5
    )
      depth[i] = 1 / clamp(inv, lo * 0.55, hi * 1.55)
  }
  maskBackdrop(rgba, w, h, depth)
  return { ...frame, depth, rgba, width: w, height: h, texture, median: 1 / middle }
}

export async function estimateViews(scene: Scene, photos: Blob[], model: Depth, report: Progress) {
  const chosen = select(scene),
    views: View[] = []
  for (const [i, frame] of chosen.entries()) {
    report(42 + Math.floor((32 * i) / chosen.length), `Estimating depth · ${i + 1} of ${chosen.length}`)
    const photo = photos[frame.pose.id]
    const view = estimate(frame, scene.landmarks, photo, await infer(model, photo, 336))
    if (view) views.push(view)
  }
  return views
}
