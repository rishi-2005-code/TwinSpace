import type { Box, Position } from "./plan"

export type Body = Position & {
  y: number
  yaw: number
  pitch: number
  vx: number
  vz: number
  stride: number
  pace: number
}
export type Input = {
  forward: number
  side: number
  jog: boolean
  turn: number
  look: number
  rise: number
}
export const idle = (): Input => ({ forward: 0, side: 0, jog: false, turn: 0, look: 0, rise: 0 })
export const spawn = (p: Position & { yaw: number; y?: number; pitch?: number }): Body => ({
  x: p.x,
  z: p.z,
  y: p.y ?? 0,
  yaw: p.yaw,
  pitch: p.pitch ?? -0.16,
  vx: 0,
  vz: 0,
  stride: 0,
  pace: 0,
})
export const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n))
const radius = 0.255
export function slide(body: Position, delta: Position, obstacles: Box[]): Position {
  const { x, z } = body
  let px = x + delta.x,
    pz = z + delta.z
  // Project a walking disk out of the nearest solid edge. Recheck both sides
  // of corners to avoid getting caught on adjoining pieces of trim.
  for (let k = 0; k < 3; k++) {
    let touched = false
    for (const b of obstacles) {
      const dx = px - b.x,
        dz = pz - b.z
      if (Math.abs(dx) >= b.w / 2 + radius || Math.abs(dz) >= b.d / 2 + radius) continue
      const ax = dx - clamp(dx, -b.w / 2, b.w / 2)
      const az = dz - clamp(dz, -b.d / 2, b.d / 2)
      const length = Math.hypot(ax, az)
      if (length >= radius) continue
      if (length > 1e-8) {
        px += ax * (radius / length - 1)
        pz += az * (radius / length - 1)
      } else if (b.w / 2 - Math.abs(dx) < b.d / 2 - Math.abs(dz))
        px = b.x + (Math.sign(x - b.x) || 1) * (b.w / 2 + radius)
      else pz = b.z + (Math.sign(z - b.z) || 1) * (b.d / 2 + radius)
      touched = true
    }
    if (!touched) break
  }
  return { x: px, z: pz }
}

export function boom(p: Position, direction: Position, distance: number, walls: Box[]) {
  let limit = distance
  for (const b of walls) {
    let near = 0,
      far = limit
    for (const axis of ["x", "z"] as const) {
      const extent = (axis === "x" ? b.w : b.d) / 2 + 0.1
      const d = direction[axis],
        offset = b[axis] - p[axis]
      if (Math.abs(d) < 1e-8) {
        if (Math.abs(offset) > extent) far = -1
        continue
      }
      const a = (offset - extent) / d,
        c = (offset + extent) / d
      near = Math.max(near, Math.min(a, c))
      far = Math.min(far, Math.max(a, c))
    }
    if (near <= far) limit = near
  }
  return Math.max(0, limit)
}
export type Move = (p: Body, delta: Position, rise: number) => { x: number; z: number; y?: number }
export function step(body: Body, input: Input, seconds: number, move: Move) {
  let left = clamp(seconds, 0, 0.1)
  while (left > 1e-8) {
    const dt = Math.min(left, 1 / 90)
    left -= dt
    body.yaw += input.turn * 1.95 * dt
    body.pitch = clamp(body.pitch + input.look * 1.4 * dt, -1.42, 1.38)
    const sin = Math.sin(body.yaw),
      cos = Math.cos(body.yaw)
    const speed = (input.jog ? 4.05 : 1.86) / Math.max(1, Math.hypot(input.forward, input.side))
    const a = 1 - Math.exp(-16 * dt)
    body.vx += ((cos * input.side - sin * input.forward) * speed - body.vx) * a
    body.vz += ((-cos * input.forward - sin * input.side) * speed - body.vz) * a
    const next = move(body, { x: body.vx * dt, z: body.vz * dt }, input.rise * dt * speed)
    const distance = Math.hypot(next.x - body.x, next.z - body.z)
    body.stride += distance * (input.jog ? 2.72 : 4.18)
    body.pace += (Math.min(1.35, distance / dt / 1.6) - body.pace) * a
    body.x = next.x
    body.z = next.z
    body.y = next.y ?? body.y
  }
}
