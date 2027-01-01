import { edgeTable, triTable } from "three/addons/objects/MarchingCubes.js"
import type { Vec } from "../types.ts"
import { add, mul, sub, dot, percentile, type Progress } from "./common.ts"
import type { View } from "./views.ts"

export type Geometry = { vertices: Float32Array; faces: Uint32Array; step: number }
type Grid = { size: Vec; start: Vec; step: number }
function grid(points: Vec[]): Grid | null {
  const sorted = [0, 1, 2].map((k) => points.map((p) => p[k]).sort((a, b) => a - b))
  const at = (q: number) => sorted.map((v) => percentile(v, q)) as Vec
  const [lo, a, b, hi] = [0.006, 0.04, 0.96, 0.994].map(at)
  const extent = Math.max(...sub(b, a))
  if (extent < 1e-6 || !Number.isFinite(extent)) return null
  const start = lo.map((v, k) => Math.max(v - extent * 0.045, a[k] - extent * 0.17)) as Vec
  const lengths = hi.map((v, k) => Math.min(v + extent * 0.045, b[k] + extent * 0.17) - start[k])
  const step = Math.max(
    Math.max(...lengths) / 216,
    Math.cbrt((lengths[0] * lengths[1] * lengths[2]) / 2900000),
  )
  const size = lengths.map((x) => Math.ceil(x / step)) as Vec
  return Math.min(...size) >= 4 ? { size, start, step } : null
}

// Accumulate signed distances along camera rays. Treat space far behind an
// observed surface as unknown. Downweight distant free-space observations.
function integrate(
  grid: Grid,
  view: View,
  total: Float32Array,
  weights: Float32Array,
  known: Uint8Array,
) {
  const {
    size: [nx, ny, nz],
    step,
    start,
  } = grid
  const { fx, fy, cx, cy, right, down, forward, pose, width: w, height: h, depth } = view
  const origin = sub(start, pose.position)
  const rowU = mul(add(mul(right, fx), mul(forward, cx)), w),
    rowV = mul(add(mul(down, fy), mul(forward, cy)), h)
  const u0 = dot(rowU, origin),
    v0 = dot(rowV, origin),
    z0 = dot(forward, origin)
  const [ux, uy, uz] = mul(rowU, step),
    [vx, vy, vz] = mul(rowV, step),
    [zx, zy, zz] = mul(forward, step)
  const band = Math.max(4 * step, view.median * 0.022)
  let i = 0
  for (let k = 0; k < nz; k++)
    for (let j = 0; j < ny; j++) {
      let u = u0 + uz * k + uy * j,
        v = v0 + vz * k + vy * j,
        z = z0 + zz * k + zy * j
      for (let a = 0; a < nx; a++, i++, u += ux, v += vx, z += zx) {
        if (z <= 0) continue
        const x = Math.floor(u / z),
          y = Math.floor(v / z)
        if (x < 1 || x >= w - 1 || y < 1 || y >= h - 1) continue
        const d = depth[y * w + x]
        if (d === 0) continue
        const signed = (d - z) / band
        if (signed < -1) continue
        const weight = signed <= 1 ? 1 : 1 / (2 * signed - 1)
        total[i] += Math.min(1, signed) * weight
        weights[i] += weight
        if (signed <= 1) known[i] = 1
      }
    }
}

function blur(data: Float32Array, scratch: Float32Array, [nx, ny, nz]: Vec) {
  // A short separable kernel. Do not wrap opposite edges of the volume.
  function pass(input: Float32Array, output: Float32Array, stride: number, n: number) {
    const block = stride * n
    for (let base = 0; base < input.length; base += block) {
      for (let i = base; i < base + stride; i++) output[i] = 0.8 * input[i] + 0.2 * input[i + stride]
      for (let i = base + stride; i < base + block - stride; i++)
        output[i] = 0.6 * input[i] + 0.2 * (input[i - stride] + input[i + stride])
      for (let i = base + block - stride; i < base + block; i++)
        output[i] = 0.8 * input[i] + 0.2 * input[i - stride]
    }
  }
  pass(data, scratch, 1, nx)
  pass(scratch, data, nx, ny)
  pass(data, scratch, nx * ny, nz)
  data.set(scratch)
}

const starts = [0, 1, 3, 0, 4, 5, 7, 4, 0, 1, 2, 3]
const ends = [1, 2, 2, 3, 5, 6, 6, 7, 4, 5, 6, 7]
const axes = [0, 1, 0, 1, 0, 1, 0, 1, 2, 2, 2, 2]
const dx = [0, 1, 1, 0, 0, 1, 1, 0],
  dy = [0, 0, 1, 1, 0, 0, 1, 1],
  dz = [0, 0, 0, 0, 1, 1, 1, 1]

// March only through observed cells. Sharing lattice edges leaves a connected
// mesh and avoids sealing unphotographed sides with artificial back walls.
function extract(
  { size: [nx, ny, nz], step, start }: Grid,
  field: Float32Array,
  known: Uint8Array,
): Geometry | null {
  const plane = nx * ny
  const offsets = [0, 1, nx + 1, nx, plane, plane + 1, plane + nx + 1, plane + nx]
  const vertices: number[] = [],
    faces: number[] = [],
    edges = new Int32Array(12)
  const history = new Int32Array(plane * 2 * 3).fill(-1)
  for (let z = 0; z < nz - 1; z++) {
    const fresh = ((z + 1) % 2) * plane * 3
    history.fill(-1, fresh, fresh + plane * 3)
    for (let y = 0; y < ny - 1; y++)
      for (let x = 0; x < nx - 1; x++) {
        const i = z * plane + y * nx + x
        if (!known[i]) continue
        let code = 0
        for (let j = 0; j < 8; j++) {
          const at = i + offsets[j]
          if (!known[at]) {
            code = 0
            break
          }
          if (field[at] < 0) code |= 1 << j
        }
        const mask = edgeTable[code]
        if (!mask) continue
        for (let e = 0; e < 12; e++) {
          if (!(mask & (1 << e))) continue
          const a = starts[e],
            b = ends[e],
            ia = i + offsets[a],
            ib = i + offsets[b]
          const key = 3 * (ia % (2 * plane)) + axes[e]
          if (history[key] === -1) {
            const t = field[ia] / (field[ia] - field[ib])
            history[key] = vertices.length / 3
            vertices.push(
              start[0] + step * (x + dx[a] + t * (dx[b] - dx[a])),
              start[1] + step * (y + dy[a] + t * (dy[b] - dy[a])),
              start[2] + step * (z + dz[a] + t * (dz[b] - dz[a])),
            )
          }
          edges[e] = history[key]
        }
        const base = 16 * code
        for (let j = base; triTable[j] >= 0; j += 3)
          faces.push(edges[triTable[j]], edges[triTable[j + 2]], edges[triTable[j + 1]])
        if (faces.length > 2400000) return null
      }
  }
  if (faces.length < 420) return null
  return { vertices: new Float32Array(vertices), faces: new Uint32Array(faces), step }
}

export function supported(faces: Uint32Array, n: number, labels?: Int16Array) {
  const roots = new Int32Array(n).fill(-1)
  function root(i: number) {
    while (roots[i] >= 0) {
      if (roots[roots[i]] >= 0) roots[i] = roots[roots[i]]
      i = roots[i]
    }
    return i
  }
  function connect(a: number, b: number) {
    let i = root(a),
      j = root(b)
    if (i === j) return
    if (roots[i] > roots[j]) [i, j] = [j, i]
    roots[i] += roots[j]
    roots[j] = i
  }
  for (let i = 0; i < faces.length; i += 3) {
    if (labels && labels[i / 3] < 0) continue
    connect(faces[i], faces[i + 1])
    connect(faces[i + 1], faces[i + 2])
  }
  let largest = 0
  for (const n of roots) largest = Math.max(largest, -n)
  const keep = new Uint8Array(n),
    minimum = Math.max(30, largest * 0.023)
  for (let i = 0; i < n; i++) if (-roots[root(i)] >= minimum) keep[i] = 1
  return keep
}

function clean({ vertices, faces, step }: Geometry): Geometry | null {
  const n = vertices.length / 3
  const keep = supported(faces, n)
  const map = new Int32Array(n)
  let count = 0
  for (let i = 0; i < n; i++) {
    if (!keep[i]) continue
    map[i] = count
    for (let k = 0; k < 3; k++) vertices[3 * count + k] = vertices[3 * i + k]
    count++
  }
  const degree = new Uint32Array(count)
  let len = 0
  for (let i = 0; i < faces.length; i += 3) {
    if (!keep[faces[i]]) continue
    for (let k = 0; k < 3; k++) {
      const j = map[faces[i + k]]
      faces[len++] = j
      degree[j] += 2
    }
  }
  if (len < 300) return null
  // Alternating Taubin passes remove voxel steps with minimal shrinkage.
  const v = vertices.subarray(0, 3 * count)
  const sum = new Float32Array(v.length)
  for (const factor of [0.5, -0.525, 0.5, -0.525, 0.5, -0.525]) {
    sum.fill(0)
    for (let i = 0; i < len; i += 3) {
      const a = faces[i] * 3,
        b = faces[i + 1] * 3,
        c = faces[i + 2] * 3
      for (let k = 0; k < 3; k++) {
        sum[a + k] += v[b + k] + v[c + k]
        sum[b + k] += v[a + k] + v[c + k]
        sum[c + k] += v[a + k] + v[b + k]
      }
    }
    for (let i = 0; i < v.length; i++) v[i] += factor * (sum[i] / degree[(i / 3) | 0] - v[i])
  }
  return { vertices: v, faces: faces.subarray(0, len), step }
}

export function fuse(landmarks: Vec[], views: View[], report: Progress): Geometry | null {
  const box = grid(landmarks)
  if (!box || views.length < 2) return null
  const n = box.size.reduce((a, b) => a * b)
  const total = new Float32Array(n),
    weights = new Float32Array(n),
    known = new Uint8Array(n)
  for (const [i, view] of views.entries()) {
    report(75 + Math.floor((10 * i) / views.length), `Fusing depth maps · ${i + 1} of ${views.length}`)
    integrate(box, view, total, weights, known)
  }
  report(86, "Extracting the shared surface")
  const scratch = new Float32Array(n)
  blur(total, scratch, box.size)
  blur(weights, scratch, box.size)
  for (let i = 0; i < n; i++) total[i] = weights[i] > 0.05 ? total[i] / weights[i] : 1
  const mesh = extract(box, total, known)
  return mesh ? clean(mesh) : null
}
