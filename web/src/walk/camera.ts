import * as T from "three"
import { boom, clamp, type Body } from "./motion"
import type { CameraMode } from "./controls"
import type { Box } from "./plan"
import type { scan } from "./scan"

type ScanHit = ReturnType<typeof scan>["hit"]
export function cameraRig(camera: T.PerspectiveCamera) {
  const origin = new T.Vector3(),
    direction = new T.Vector3()
  let distance = 2.86,
    eye = 1.62
  return function frame(
    body: Body,
    mode: CameraMode,
    dt: number,
    snap: boolean,
    solids: Box[] | null,
    cast: ScanHit | null,
    bobbing: boolean,
  ) {
    const { x, y, z, pitch, yaw, stride, pace } = body
    const cp = Math.cos(pitch),
      sy = Math.sin(yaw),
      cy = Math.cos(yaw)
    direction.set(sy * cp, -Math.sin(pitch), cy * cp)
    let target = mode === "third" ? 2.86 : 0
    if (target > 0) {
      origin.set(x, y + 1.23, z)
      if (solids) {
        target = boom(body, direction, target, solids)
        // Keep the full boom below the lintel, even in a narrow doorway.
        if (direction.y > 0) target = Math.min(target, 1.178 / direction.y)
      }
      if (cast) {
        const hit = cast(origin, direction, target + 0.14)
        if (hit) target = Math.min(target, Math.max(0, hit.distance - 0.14))
      }
      if (direction.y < 0) target = Math.min(target, -1.064 / direction.y)
      if (target < 1.39 || Math.abs(pitch) > 1.04) target = 0
    }
    // Retract immediately to keep occluders out of view, then extend gently.
    if (snap || target < distance) distance = target
    else distance += (target - distance) * (1 - Math.exp(-9 * dt))
    if (Math.abs(distance - target) < 0.004) distance = target
    const follow = clamp((distance - 1.23) / 1.4, 0, 1)
    const bob = bobbing ? 0.013 * Math.sin(stride * 2) * pace : 0
    const height = y + 1.62 - 0.39 * follow + bob * (1 - 0.88 * follow)
    eye = snap ? height : eye + (height - eye) * (1 - Math.exp(-20 * dt))
    if (Math.abs(eye - height) < 0.0004) eye = height
    camera.position.set(x, eye, z).addScaledVector(direction, distance)
    if (solids) camera.position.y = clamp(camera.position.y, 0.145, 2.393)
    camera.rotation.set(pitch, yaw, 0, "YXZ")
    camera.updateMatrixWorld()
    return { showBody: distance >= 1.38, moving: distance !== target || eye !== height }
  }
}
