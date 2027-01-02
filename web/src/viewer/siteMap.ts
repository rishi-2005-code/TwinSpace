import * as T from "three"
import { Raster } from "../walk/raster"
import type { Twin, Vec } from "../types"

// A narrow lens makes the plan close to orthographic. Always use the same
// projection for the image and pins, even when the current orbit is sectioned.
export function siteMap(twin: Twin) {
  const [lo, hi] = twin.result!.bounds
  const min = new T.Vector3().fromArray(lo)
  const max = new T.Vector3().fromArray(hi)
  const middle = min.clone().lerp(max, 0.5)
  const bounds = max.clone().sub(min)
  const front = twin.result?.mode === "depth" || bounds.z < bounds.y * 0.18
  const side = !front && bounds.x < bounds.y * 0.18
  const aspect = 1.5
  const visibleWidth = side ? bounds.z : bounds.x
  const visibleHeight = front || side ? bounds.y : bounds.z
  const height = Math.max(visibleHeight, visibleWidth / aspect, 0.01) * 1.16
  const range = Math.max(height * 110, bounds.length() * 28)
  const camera = new T.PerspectiveCamera(
    T.MathUtils.radToDeg(Math.atan(height / (2 * range))) * 2,
    aspect,
    0.01,
    range * 2,
  )
  const normal = front ? new T.Vector3(0, 0, 1) : side ? new T.Vector3(1, 0, 0) : new T.Vector3(0, 1, 0)
  camera.position.copy(middle).addScaledVector(normal, range)
  if (!front && !side) camera.up.set(0, 0, -1)
  camera.lookAt(middle)
  camera.updateMatrixWorld(true)
  function project(v: Vec) {
    const point = new T.Vector3().fromArray(v).project(camera)
    return {
      left: 50 + 50 * point.x,
      top: 50 - 50 * point.y,
      inside: Math.abs(point.x) <= 1 && Math.abs(point.y) <= 1 && Math.abs(point.z) <= 1,
    }
  }
  return {
    camera,
    aspect,
    project,
    name: front ? "Front elevation" : side ? "Side elevation" : "Top view",
  }
}

export function drawSiteMap(
  canvas: HTMLCanvasElement,
  source: T.Group,
  view: ReturnType<typeof siteMap>,
  create?: (w: number, h: number) => HTMLCanvasElement,
) {
  const renderer = new Raster(canvas, create)
  const scene = new T.Scene()
  scene.background = new T.Color("#f0f1f6")
  const model = source.clone(true)
  scene.add(model)
  try {
    renderer.size(768, 768 / view.aspect)
    renderer.render(scene, view.camera)
  } finally {
    scene.clear()
    renderer.dispose()
  }
}
