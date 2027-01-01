import { clamp, type Mesh, type Progress, type Surface } from "./common.ts"
import { type Geometry, supported } from "./volume.ts"
import type { Scene, View } from "./views.ts"

// Score candidate cameras using viewing angle, projected resolution, proximity
// to an image edge, and agreement with the depth at all three triangle corners.
function choose({ vertices: v, faces: f, step }: Geometry, views: View[], report: Progress) {
  const n = v.length / 3,
    m = f.length / 3
  const center = new Float32Array(f.length),
    normal = new Float32Array(f.length)
  const degree = new Float32Array(n)
  for (let i = 0; i < f.length; i += 3) {
    const a = 3 * f[i],
      b = 3 * f[i + 1],
      c = 3 * f[i + 2]
    const x = v[b] - v[a],
      y = v[b + 1] - v[a + 1],
      z = v[b + 2] - v[a + 2]
    const u = v[c] - v[a],
      t = v[c + 1] - v[a + 1],
      w = v[c + 2] - v[a + 2]
    const nx = y * w - z * t,
      ny = z * u - x * w,
      nz = x * t - y * u
    const length = Math.max(1e-12, Math.sqrt(nx * nx + ny * ny + nz * nz))
    normal[i] = nx / length
    normal[i + 1] = ny / length
    normal[i + 2] = nz / length
    for (let k = 0; k < 3; k++) {
      center[i + k] = (v[a + k] + v[b + k] + v[c + k]) / 3
      degree[f[i + k]]++
    }
  }
  const certainty = new Float32Array(n)
  const best = new Float32Array(m),
    scores: Float32Array[] = []
  for (const [j, view] of views.entries()) {
    if (j % 4 === 0) report(88 + Math.floor((4 * j) / views.length), "Checking photo visibility")
    const { forward: d, right: r, down: b, fx, fy, cx, cy, width: w, height: h, depth } = view
    const [px, py, pz] = view.pose.position
    const border = 0.08 * Math.min(w, h)
    certainty.fill(0)
    for (let i = 0; i < n; i++) {
      const x = v[3 * i] - px,
        y = v[3 * i + 1] - py,
        z = v[3 * i + 2] - pz
      const s = x * d[0] + y * d[1] + z * d[2]
      if (s <= 0) continue
      const u = w * (cx + (fx * (x * r[0] + y * r[1] + z * r[2])) / s),
        t = h * (cy + (fy * (x * b[0] + y * b[1] + z * b[2])) / s)
      const edge = Math.min(u, w - u, t, h - t) - 1
      if (edge <= 0) continue
      const depthHere = depth[Math.floor(t) * w + Math.floor(u)]
      if (depthHere <= 0) continue
      const residual = Math.abs(depthHere - s) / Math.max(2 * step, 0.016 * s)
      if (residual < 4) certainty[i] = Math.sqrt(Math.min(1, edge / border)) / (1 + residual * residual)
    }
    const raw = new Float32Array(m)
    for (let i = 0; i < m; i++) {
      const a = 3 * i
      const weight = Math.min(certainty[f[a]], certainty[f[a + 1]], certainty[f[a + 2]])
      if (!weight) continue
      const x = px - center[a],
        y = py - center[a + 1],
        z = pz - center[a + 2]
      const len = Math.max(1e-8, Math.sqrt(x * x + y * y + z * z))
      const facing = Math.abs(x * normal[a] + y * normal[a + 1] + z * normal[a + 2]) / len
      const score = (weight * facing ** 1.6 * fx * w) / len
      raw[i] = score
      if (score > best[i]) best[i] = score
    }
    scores.push(raw)
  }
  // Diffuse the relative scores through shared vertices to avoid a patchwork
  // of tiny texture fragments. Invisible triangles cannot acquire a label.
  report(92, "Blending neighboring photo regions")
  const labels = new Int16Array(m).fill(-1),
    winning = new Float32Array(m)
  const smoothed = new Float32Array(m),
    sum = new Float32Array(n)
  scores.forEach((score, j) => {
    for (let i = 0; i < m; i++) smoothed[i] = best[i] > 0.001 ? score[i] / best[i] : 0
    for (let pass = 0; pass < 5; pass++) {
      sum.fill(0)
      for (let i = 0; i < m; i++) {
        const s = smoothed[i]
        sum[f[3 * i]] += s
        sum[f[3 * i + 1]] += s
        sum[f[3 * i + 2]] += s
      }
      for (let i = 0; i < m; i++) {
        const a = f[3 * i],
          b = f[3 * i + 1],
          c = f[3 * i + 2]
        smoothed[i] = (sum[a] + sum[b] + sum[c]) / (degree[a] + degree[b] + degree[c])
      }
    }
    for (let i = 0; i < m; i++) {
      const s = smoothed[i] ** 2 * Math.sqrt(score[i])
      if (s > winning[i]) {
        winning[i] = s
        labels[i] = j
      }
    }
  })
  return labels
}

export function paint(g: Geometry, scene: Scene, views: View[], report: Progress): Mesh | null {
  const { vertices: v, faces: f } = g
  const labels = choose(g, views, report)
  const n = v.length / 3
  const keep = supported(f, n, labels)
  const map = new Int32Array(n).fill(-1),
    local = new Int32Array(n)
  const xyz = new Float32Array(v.length),
    rgb = new Uint8Array(v.length)
  const surfaces: Surface[] = []
  let count = 0,
    faceCount = 0
  report(94, "Projecting photo textures")
  views.forEach((view, j) => {
    local.fill(-1)
    const {
      right: r,
      down: b,
      forward: d,
      fx,
      fy,
      cx,
      cy,
      pose,
      width: w,
      height: h,
      rgba,
      texture,
    } = view
    const ids: number[] = [],
      uv: number[] = [],
      indices: number[] = []
    for (let i = 0; i < labels.length; i++) {
      if (labels[i] !== j || !keep[f[3 * i]]) continue
      for (let k = 0; k < 3; k++) {
        const id = f[3 * i + k]
        if (local[id] === -1) {
          const x = v[3 * id] - pose.position[0],
            y = v[3 * id + 1] - pose.position[1],
            z = v[3 * id + 2] - pose.position[2]
          const s = x * d[0] + y * d[1] + z * d[2]
          const u = clamp(cx + (fx * (x * r[0] + y * r[1] + z * r[2])) / s, 0, 0.999999)
          const t = clamp(cy + (fy * (x * b[0] + y * b[1] + z * b[2])) / s, 0, 0.999999)
          if (map[id] === -1) {
            map[id] = count++
            const pixel = 4 * (Math.floor(t * h) * w + Math.floor(u * w))
            for (let p = 0; p < 3; p++) {
              xyz[3 * map[id] + p] = v[3 * id + p]
              rgb[3 * map[id] + p] = rgba[pixel + p]
            }
          }
          local[id] = ids.length
          ids.push(map[id])
          uv.push(u, t)
        }
        indices.push(local[id])
      }
    }
    if (indices.length) {
      faceCount += indices.length / 3
      surfaces.push({
        id: pose.id,
        texture,
        vertices: new Uint32Array(ids),
        uv: new Float32Array(uv),
        indices: new Uint32Array(indices),
      })
    }
  })
  if (faceCount < 100 || surfaces.length < 2) return null
  return {
    xyz: xyz.slice(0, count * 3),
    rgb: rgb.slice(0, count * 3),
    surfaces,
    tracks: scene.landmarks.length,
    error: Math.round(scene.error * 1000) / 1000,
    poses: scene.frames.map((f) => f.pose),
  }
}
