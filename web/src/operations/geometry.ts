import { distance, formatDistance, type Studio, type Vec, type Mark, type Area } from "../types"

// Newell's vector gives the planar area of a tilted, even concave, boundary.
// Project to its dominant coordinate plane to detect crossed edges.
export function polygon(points: Vec[]) {
  const n = points.length
  const normal: Vec = [0, 0, 0],
    center: Vec = [0, 0, 0]
  let perimeter = 0
  for (let j = 0; j < n; j++) {
    const p = points[j],
      q = points[(j + 1) % n]
    perimeter += distance(p, q)
    for (let k = 0; k < 3; k++) {
      center[k] += p[k] / n
      const a = (k + 1) % 3,
        b = (k + 2) % 3
      normal[k] += p[a] * q[b] - p[b] * q[a]
    }
  }
  const size = Math.hypot(...normal)
  let error = n < 3 ? "Pick at least three corners." : n > 64 ? "Use up to 64 corners." : ""
  if (!error && points.some((p, i) => points.some((q, j) => i < j && distance(p, q) < 1e-4)))
    error = "Each corner must be distinct."
  if (!error && size < 2e-8) error = "Choose an outline with a positive area and no crossed edges."
  const axis = normal.findIndex((a) => Math.abs(a) === Math.max(...normal.map(Math.abs)))
  const x = (axis + 1) % 3,
    y = (axis + 2) % 3
  const turn = (a: Vec, b: Vec, c: Vec) => (b[x] - a[x]) * (c[y] - a[y]) - (b[y] - a[y]) * (c[x] - a[x])
  const inLine = (a: Vec, b: Vec, c: Vec) =>
    [x, y].every((k) => c[k] >= Math.min(a[k], b[k]) - 1e-9 && c[k] <= Math.max(a[k], b[k]) + 1e-9)
  const side = (a: Vec, b: Vec, c: Vec) =>
    Math.abs(turn(a, b, c)) < 1e-10 ? 0 : Math.sign(turn(a, b, c))
  let deviation = 0
  for (let i = 0; i < n && !error; i++) {
    const a = points[i],
      b = points[(i + 1) % n]
    deviation = Math.max(
      deviation,
      Math.abs(normal.reduce((v, k, j) => v + k * (a[j] - center[j]), 0) / size),
    )
    for (let k = i + 2; k < n; k++) {
      if (i === 0 && k === n - 1) continue
      const c = points[k],
        d = points[(k + 1) % n]
      const u = side(a, b, c),
        v = side(a, b, d),
        w = side(c, d, a),
        t = side(c, d, b)
      if (
        (u * v < 0 && w * t < 0) ||
        (!u && inLine(a, b, c)) ||
        (!v && inLine(a, b, d)) ||
        (!w && inLine(c, d, a)) ||
        (!t && inLine(c, d, b))
      ) {
        error = "The outline crosses itself. Undo the last corner and follow the edge."
        break
      }
    }
  }
  return { area: size / 2, perimeter, center, error, deviation, uneven: deviation > perimeter * 0.008 }
}
export const corners = (mark: Area) => [mark.a, ...mark.points]
export function dimensions(value: number, studio: Studio, power = 1) {
  const factor = studio.scale === null ? 1 : studio.scale / (studio.unit === "ft" ? 0.3048 : 1)
  const unit = studio.scale === null ? "units" : studio.unit
  const number = value * factor ** power
  return (
    (number > 0 && number < 0.01 ? number.toPrecision(2) : number.toFixed(2)) +
    " " +
    unit +
    (power === 2 ? "²" : "")
  )
}
export const measureText = (m: Exclude<Mark, { kind: "pin" }>, s: Studio) =>
  m.kind === "area" ? dimensions(polygon(corners(m)).area, s, 2) : formatDistance(m, s)
