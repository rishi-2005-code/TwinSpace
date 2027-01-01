import { clamp } from "./motion"
export type ViewAngle = { yaw: number; pitch: number; fov: number }
export const level = (): ViewAngle => ({ yaw: 0, pitch: 0, fov: 79 })

type Pixels = Pick<ImageData, "data" | "width" | "height">

// Project a genuine equirectangular capture onto a rectilinear view. Interpolate
// across the horizontal seam and clamp at the poles. A flat photo never enters
// this path unless its owner explicitly marks it as a 360-degree capture.
export function surround(source: Pixels, target: Pixels, view: ViewAngle) {
  const { data, width: w, height: h } = source
  const { data: out, width: W, height: H } = target
  const cp = Math.cos(view.pitch),
    sp = Math.sin(view.pitch)
  const lens = (2 * Math.tan((view.fov * Math.PI) / 360)) / Math.min(W, H)
  const shift = (view.yaw / (2 * Math.PI) + 0.5) * w - 0.5
  let i = 0
  for (let y = 0; y < H; y++) {
    const py = (H / 2 - y - 0.5) * lens
    const forward = cp - sp * py,
      up = sp + cp * py
    for (let x = 0; x < W; x++) {
      const px = (x + 0.5 - W / 2) * lens
      const u = shift + (Math.atan2(px, forward) * w) / (2 * Math.PI)
      const v = clamp(
        (0.5 - Math.atan2(up, Math.sqrt(forward * forward + px * px)) / Math.PI) * h - 0.5,
        0,
        h - 1,
      )
      const left = Math.floor(u),
        top = Math.floor(v),
        a = u - left,
        b = v - top
      const x0 = ((left % w) + w) % w,
        x1 = (x0 + 1) % w
      const j = (top * w + x0) * 4,
        k = (top * w + x1) * 4
      const offset = top + 1 < h ? w * 4 : 0
      for (let c = 0; c < 3; c++) {
        const above = data[j + c] * (1 - a) + data[k + c] * a
        const below = data[j + offset + c] * (1 - a) + data[k + offset + c] * a
        out[i++] = above * (1 - b) + below * b
      }
      out[i++] = 255
    }
  }
}
