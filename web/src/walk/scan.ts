import * as T from "three"
import type { Twin, Pose, Vec } from "../types"
import type { Parts } from "./pieces"
import { painted, panel, carpetShadow } from "./surfaces"
import { contact } from "./contact"
import { clamp, spawn, type Move } from "./motion"

export function metrics(twin: Twin) {
  const [lo, hi] = twin.result!.bounds
  const preset = twin.category === "Interior" ? 0.86 : twin.category === "Residential" ? 1.75 : 2.6
  const scale = twin.studio.scale ?? preset
  const point = ([x, y, z]: Vec) => new T.Vector3(x * scale, (y - lo[1]) * scale, z * scale)
  const min = point(lo),
    max = point(hi),
    size = max.clone().sub(min)
  const span = Math.max(size.x, size.z, size.y, 1)
  const location = (pose: Pose) => {
    const p = point(pose.position),
      [x, y, z] = pose.direction
    return spawn({
      x: p.x,
      y: p.y - 1.62,
      z: p.z,
      yaw: Math.atan2(-x, -z),
      pitch: Math.atan2(y, Math.hypot(x, z)),
    })
  }
  const pin = twin.studio.marks.find(
    (m) => m.kind === "pin" && /entrance|front door|lobby/i.test(m.label),
  )
  const x = pin ? point(pin.a).x : (min.x + max.x) / 2
  const outside = spawn({ x, z: max.z + Math.max(5, span * 0.29), yaw: 0, pitch: 0.075 })
  const limit = span + Math.max(20, span * 0.6)
  return { point, scale, size, span, min, max, limit, outside, location }
}

// Try an outward view first, then alternate sides and heights. A ray from the
// eye catches intervening walls even when the pin lies just inside a surface.
// This is a virtual viewpoint, never a claim about physical access.
export function inspectionEye(
  pin: Vec,
  measure: ReturnType<typeof metrics>,
  hit: ReturnType<typeof contact>["hit"],
  depth = false,
) {
  const target = measure.point(pin)
  const center = measure.min.clone().lerp(measure.max, 0.5)
  const start = depth ? 0 : Math.atan2(target.x - center.x, target.z - center.z)
  const radius = clamp(measure.span * 0.125, 0.6, 8)
  const delta = new T.Vector3(),
    eye = new T.Vector3()
  let best: ReturnType<typeof spawn> | undefined,
    score = -1
  for (const distance of [radius, radius * 0.52, radius * 0.24]) {
    for (const elevation of depth ? [0.06, 0.32, 0.76] : [0.44, 0.8, 0.13, 1.19, -0.26]) {
      for (const turn of [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6]) {
        const yaw = start + (turn * Math.PI) / 6,
          flat = Math.cos(elevation)
        delta.set(-flat * Math.sin(yaw), -Math.sin(elevation), -flat * Math.cos(yaw))
        eye.copy(target).addScaledVector(delta, -distance)
        if (eye.y < 0.1 || Math.max(Math.abs(eye.x), Math.abs(eye.z), eye.y) > measure.limit) continue
        const first = hit(eye, delta, distance)
        const clear = first ? first.distance / distance : 1
        if (clear > score) {
          best = spawn({ x: eye.x, y: eye.y - 1.62, z: eye.z, yaw, pitch: -elevation })
          score = clear
          if (clear > 0.989) return best
        }
      }
    }
  }
  return best ?? { ...measure.outside }
}

export function scan(p: Parts, group: T.Group, source: T.Group, twin: Twin) {
  const measure = metrics(twin)
  const { scale, span, min, max, size, limit } = measure
  const model = source.clone(true)
  model.scale.setScalar(scale)
  model.position.y = -twin.result!.bounds[0][1] * scale
  group.add(model)
  // Only cloned materials are owned by this walk. Maps and mesh buffers are
  // shared with the orbit viewer and remain available after exit.
  const material = (m: T.Material) =>
    p.ink("scan-" + m.uuid, () => {
      const own = m.clone()
      own.clippingPlanes = null
      own.side = T.DoubleSide
      return own
    })
  model.traverse((o) => {
    if (o instanceof T.Mesh)
      o.material = Array.isArray(o.material) ? o.material.map(material) : material(o.material)
  })
  const contacts = contact(model)
  const half = limit * 2.25
  const paving = painted(p, "scan-grid", 512, 512, (c, w, h) => {
    c.fillStyle = "#dadad4"
    c.fillRect(0, 0, w, h)
    c.strokeStyle = "#c2c3bd"
    c.lineWidth = 2
    for (let i = 0; i <= 8; i++) {
      c.beginPath()
      c.moveTo(i * 64, 0)
      c.lineTo(i * 64, h)
      c.moveTo(0, i * 64)
      c.lineTo(w, i * 64)
      c.stroke()
    }
  }) as T.MeshBasicMaterial
  const tile = paving.map!
  tile.wrapS = tile.wrapT = T.RepeatWrapping
  tile.repeat.setScalar(half / 4)
  panel(p, group, 0, -0.035, 0, 2 * half, 2 * half, paving).rotation.x = -Math.PI / 2
  carpetShadow(
    p,
    group,
    (min.x + max.x) / 2,
    (min.z + max.z) / 2,
    Math.max(2, size.x * 1.67),
    Math.max(2, size.z * 1.66),
    -0.024,
  )
  const move =
    (freely: boolean): Move =>
    (b, d, rise) => {
      const hit = freely ? { x: b.x + d.x, z: b.z + d.z, y: b.y + rise } : contacts.walk(b, d)
      return {
        x: clamp(hit.x, -limit, limit),
        z: clamp(hit.z, -limit, limit),
        y: clamp(hit.y, freely ? -span : -0.01, limit),
      }
    }
  return {
    measure,
    move,
    inspect: (pin: Vec) => inspectionEye(pin, measure, contacts.hit, twin.result?.mode === "depth"),
    hit: contacts.hit,
    dispose: contacts.dispose,
  }
}
