import { campusFor, type Campus, type Stop } from "../campuses"
import geometry from "../samples.json"
import type { Twin } from "../types"
import { spawn } from "./motion"
import type { Position } from "./plan"

export function siteScale(twin: Twin, campus: Campus) {
  return (twin.studio.scale ?? geometry[campus.id].scale) / geometry[campus.id].scale
}

export function visit(twin: Twin, stop: Stop, approach = false) {
  const campus = campusFor(twin)
  if (!campus) throw new Error("This project does not have a campus tour.")
  const scale = siteScale(twin, campus)
  const [x, z] = stop.from
  const [tx, tz] = stop.room?.door ?? [stop.target[0], stop.target[2]]
  const yaw = Math.atan2(x - tx, z - tz)
  const entry = !!(approach && stop.room)
  return spawn({
    x: (entry ? tx + Math.sin(yaw) * 1.81 : x) * scale,
    y:
      (entry && campus.id === "eib-bengaluru" && ["it", "library"].includes(stop.key) ? 0.581 : 0.228) *
      scale,
    z: (entry ? tz + Math.cos(yaw) * 1.81 : z) * scale,
    yaw,
    pitch: entry ? 0.018 : (stop.pitch ?? 0.025),
  })
}

export function nearby(twin: Twin, pos: Position & { y: number }) {
  const campus = campusFor(twin)
  if (!campus) return null
  const scale = siteScale(twin, campus)
  if (pos.y / scale > 2.4) return null
  let distance = 4.05
  let closest: Stop | null = null
  for (const stop of campus.stops) {
    if (!stop.room) continue
    const [dx, dz] = stop.room.door
    const x = pos.x / scale - dx,
      z = pos.z / scale - dz
    const d = Math.hypot(x, z)
    // Only offer the outside of a portal, not the other side of a wall.
    if (d < distance && (stop.from[0] - dx) * x + (stop.from[1] - dz) * z >= -0.2) {
      closest = stop
      distance = d
    }
  }
  return closest
}
