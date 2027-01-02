import { lobby, inside, type Box, type Plan, type Position } from "./plan"
import { clamp, idle, type Body } from "./motion"

const separation = (a: Position, b: Position) => Math.hypot(a.x - b.x, a.z - b.z)

// Build a short-lived occupancy grid only when a destination is selected.
// Inflation leaves room to turn while the actual capsule still handles contact.
export function pathTo(plan: Plan, obstacles: Box[], from: Position, to: Position) {
  const valid = (p: Position) =>
    inside(lobby, p, -0.18) ||
    (Math.abs(p.x) < 1.55 && p.z <= 0.5 && p.z > -plan.length + 0.18) ||
    plan.suites.some((s) => inside(s, p, -0.18) || Math.hypot(p.x - s.door.x, p.z - s.door.z) < 0.62)
  if (!valid(to) || obstacles.some((b) => inside(b, to, 0.27))) return []
  return gridRoute(plan.left, -plan.length, plan.right, lobby.d, obstacles, from, to)
}

export function gridRoute(
  left: number,
  topEdge: number,
  right: number,
  bottomEdge: number,
  obstacles: Box[],
  from: Position,
  to: Position,
  spacing = 0.18,
  pad = 0.425,
) {
  const W = Math.ceil((right - left) / spacing) + 1,
    H = Math.ceil((bottomEdge - topEdge) / spacing) + 1
  if (!Number.isFinite(W * H) || W * H > 1100000 || W < 3 || H < 3) return []
  const previous = new Int32Array(W * H).fill(-1),
    queue = new Int32Array(W * H)
  const col = (x: number) => (x - left) / spacing,
    row = (z: number) => (z - topEdge) / spacing
  const coords = (i: number) => ({
    x: left + (i % W) * spacing,
    z: topEdge + Math.floor(i / W) * spacing,
  })
  for (const b of obstacles) {
    const l = Math.max(0, Math.ceil(col(b.x - b.w / 2 - pad))),
      r = Math.min(W - 1, Math.floor(col(b.x + b.w / 2 + pad)))
    const top = Math.max(0, Math.ceil(row(b.z - b.d / 2 - pad))),
      bottom = Math.min(H - 1, Math.floor(row(b.z + b.d / 2 + pad)))
    if (l > r || top > bottom) continue
    for (let y = top; y <= bottom; y++) previous.fill(-2, y * W + l, y * W + r + 1)
  }
  function nearest(p: Position) {
    const x = Math.round(col(p.x)),
      y = Math.round(row(p.z))
    let choice = -1,
      score = 0.78
    for (let j = Math.max(0, y - 4); j <= Math.min(y + 4, H - 1); j++) {
      for (let i = Math.max(0, x - 4); i <= Math.min(x + 4, W - 1); i++) {
        const cell = j * W + i
        if (previous[cell] !== -1) continue
        const distance = separation(p, coords(cell))
        if (distance < score) {
          choice = cell
          score = distance
        }
      }
    }
    return choice
  }
  const start = nearest(from),
    end = nearest(to)
  if (start < 0 || end < 0) return []
  previous[start] = start
  queue[0] = start
  let head = 0,
    tail = 1
  const offsets = [-1, 1, -W, W]
  while (head < tail && previous[end] === -1) {
    const at = queue[head++]
    for (const delta of offsets) {
      const next = at + delta
      if (previous[next] !== -1 || next % W === 0 || next % W === W - 1) continue
      previous[next] = at
      queue[tail++] = next
    }
  }
  if (previous[end] < 0) return []
  const cells = [end]
  for (let i = end; i !== start;) cells.push((i = previous[i]))
  // Simplify the grid path by line-of-sight, keeping each section clear of
  // the inflated obstacles. Step at half-cell intervals through the grid.
  function clear(left: number, right: number) {
    const x = left % W,
      y = Math.floor(left / W),
      dx = (right % W) - x,
      dy = Math.floor(right / W) - y
    const n = Math.max(Math.abs(dx), Math.abs(dy)) * 2
    for (let i = 1; i < n; i++) {
      if (previous[Math.round(y + (dy * i) / n) * W + Math.round(x + (dx * i) / n)] === -2) return false
    }
    return true
  }
  const points: Position[] = []
  for (let i = cells.length - 1; i > 0;) {
    let j = i - 1
    while (j > 0 && clear(cells[i], cells[j - 1])) j--
    points.push(coords(cells[j]))
    i = j
  }
  points.push({ x: to.x, z: to.z })
  return points
}

export function guide(path: Position[], destinationYaw?: number, pitch = -0.112) {
  const points = [...path]
  let last = Infinity,
    stuck = 0
  return (p: Body, dt: number, fast: boolean) => {
    const input = idle()
    while (points.length && separation(p, points[0]) < (points.length === 1 ? 0.125 : 0.21)) {
      points.shift()
      last = Infinity
      stuck = 0
    }
    const at = points[0]
    const distance = at ? separation(at, p) : 0
    const heading = at ? Math.atan2(p.x - at.x, p.z - at.z) : (destinationYaw ?? p.yaw)
    const d = heading - p.yaw,
      turn = Math.atan2(Math.sin(d), Math.cos(d))
    input.turn = clamp(turn * 3, -1.45, 1.45)
    input.look = clamp((pitch - p.pitch) * 3, -1, 1)
    if (!at)
      return { input, done: Math.abs(turn) < 0.04 && Math.abs(p.pitch - pitch) < 0.03, blocked: false }
    stuck = last - distance < 0.0004 ? stuck + dt : 0
    last = distance
    input.jog = fast && distance > 1.1
    const speed = clamp(distance * 2.2, 0.24, 1)
    input.forward = Math.cos(turn) * speed
    input.side = -Math.sin(turn) * speed
    return { input, done: false, blocked: stuck > 1.3 }
  }
}
