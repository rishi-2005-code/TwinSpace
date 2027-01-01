import type { Room } from "./rooms"

export type Position = { x: number; z: number }
export type Box = Position & { w: number; d: number }
export type Suite = Box & { room: Room; index: number; sign: number; door: Position }
export const hall = 1.8
export const aperture = 1.68
export const lobby = { x: 0, z: 3.65, w: 9.6, d: 7.3 }
export const start = { x: 0, z: 4.05, yaw: 0 }
export function local(suite: Suite, x: number, z: number) {
  return { x: suite.x + suite.sign * z, z: suite.z - suite.sign * x }
}
export function inside(box: Box, pos: Position, pad = 0) {
  return Math.abs(box.x - pos.x) <= box.w / 2 + pad && Math.abs(box.z - pos.z) <= box.d / 2 + pad
}

// Facing down the gallery (-Z), each pair of entries opens left and right.
// A room's local +Z is always the door. Independent runs allow unequal widths.
export function floorPlan(rooms: Room[]) {
  const ends = [0, 0]
  const suites: Suite[] = rooms.map((room, index) => {
    const side = index % 2,
      sign = side === 0 ? 1 : -1
    const z = -ends[side] - room.width / 2
    ends[side] += room.width
    return {
      room,
      index,
      sign,
      x: -sign * (hall + room.depth / 2),
      z,
      w: room.depth,
      d: room.width,
      door: { x: -sign * hall, z },
    }
  })
  const length = Math.max(...ends, 5)
  const walls: Box[] = []
  function wall(x: number, z: number, w: number, d: number) {
    if (w > 0.001 && d > 0.001) walls.push({ x, z, w, d })
  }
  const half = lobby.w / 2
  wall(0, lobby.d, lobby.w + 0.18, 0.18)
  wall(0, -length, 2 * hall + 0.18, 0.18)
  for (const sign of [-1, 1]) {
    wall(sign * half, lobby.z, 0.18, lobby.d)
    wall((sign * (half + hall)) / 2, 0, half - hall, 0.18)
    const end = ends[sign < 0 ? 0 : 1]
    wall(sign * hall, -(end + length) / 2, 0.18, length - end)
  }
  for (const r of suites) {
    const span = (r.d - aperture) / 2
    for (const direction of [-1, 1]) {
      wall(r.door.x, r.z + (direction * (aperture + span)) / 2, 0.18, span)
      wall(r.x, r.z + (direction * r.d) / 2, r.w, 0.16)
    }
    wall(r.x - (r.sign * r.w) / 2, r.z, 0.18, r.d + 0.16)
  }
  // Merge two back-to-back partitions into a single continuous wall.
  const merged = new Map<string, Box>()
  for (const w of walls) {
    const key = w.w > w.d ? [Math.sign(w.x), w.z.toFixed(4), w.d].join("/") : null
    if (key && Math.abs(w.x) > hall && w.d === 0.16) {
      if ((merged.get(key)?.w ?? 0) < w.w) merged.set(key, w)
    } else merged.set("edge" + merged.size, w)
  }
  const left = Math.min(-half, ...suites.map((s) => s.x - s.w / 2))
  const right = Math.max(half, ...suites.map((s) => s.x + s.w / 2))
  return { suites, length, walls: Array.from(merged.values()), left, right }
}
export type Plan = ReturnType<typeof floorPlan>
export function arrival(s: Suite) {
  return { ...local(s, 0, s.room.depth / 2 - 1.25), yaw: (s.sign * Math.PI) / 2 }
}
export function currentRoom(plan: Plan, p: Position) {
  return plan.suites.find((s) => inside(s, p)) ?? null
}
