import type { Orbit } from "../types"

// Keep the full saved vertical and horizontal field when the viewport gets narrower.
export function fittedFov(camera: Pick<Orbit, "fov" | "aspect">, aspect: number) {
  const slope = Math.tan((camera.fov * Math.PI) / 360) * Math.max(1, camera.aspect / aspect)
  return Math.min(179, (Math.atan(slope) * 360) / Math.PI)
}
