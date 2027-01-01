import type { Pose, Result, Vec } from "../types.ts"
export type Progress = (percent: number, stage: string) => void
export type Mesh = {
  xyz: Float32Array
  rgb: Uint8Array
  surfaces: Surface[]
  poses: Pose[]
  tracks: number
  error: number | null
}
export type Surface = {
  indices: Uint32Array
  uv: Float32Array
  vertices: Uint32Array
  texture: Blob
  id: number
}
export type Build = { glb: Blob; ply: Blob; result: Result }
export type Message = { progress: number; stage: string } | { done: Build } | { error: string }
export const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x))
export const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const add = (a: Vec, b: Vec): Vec => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
export const mul = (a: Vec, t: number): Vec => [a[0] * t, a[1] * t, a[2] * t]
export const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
export const cross = (a: Vec, b: Vec): Vec => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
]
export const norm = (p: Vec) => Math.hypot(...p)
export const unit = (p: Vec) => mul(p, 1 / Math.max(1e-10, norm(p)))
export function percentile(values: number[], q: number) {
  return values[Math.min(values.length - 1, Math.floor(values.length * q))]
}
export async function readPhoto(photo: Blob, width?: number, height?: number) {
  const bitmap = await createImageBitmap(photo)
  const w = width ?? bitmap.width,
    h = height ?? bitmap.height
  const scale = Math.max(w / bitmap.width, h / bitmap.height)
  const canvas = new OffscreenCanvas(w, h)
  const ctx = canvas.getContext("2d", { willReadFrequently: true, alpha: false })!
  ctx.imageSmoothingQuality = "high"
  const bw = bitmap.width * scale,
    bh = bitmap.height * scale
  ctx.drawImage(bitmap, (w - bw) / 2, (h - bh) / 2, bw, bh)
  bitmap.close()
  return { w, h, canvas, ctx }
}
export async function fetchBinary(path: string) {
  const res = await fetch(path)
  if (!res.ok) throw new Error("A reconstruction file is unavailable. Check your connection and retry.")
  return res.arrayBuffer()
}
