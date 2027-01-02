import { campusFor } from "../campuses"
import type { Twin } from "../types"

// Add context to exported studies without painting over the live viewport.
// User scans keep their original canvas, including an unaltered photo texture.
export function caption(twin: Twin, room: boolean) {
  const campus = campusFor(twin)
  if (campus) return campus.name + (room ? "  ·  Estimated interior" : "  ·  Estimated layout")
  return room ? "TwinSpace  ·  Illustrative interior" : null
}

export function stamp(ctx: CanvasRenderingContext2D, text: string) {
  const { width, height } = ctx.canvas
  const size = Math.max(10, Math.min(28, Math.round(Math.min(width, height) / 37)))
  const margin = Math.min(Math.round(size * 0.91), width / 16, height / 16)
  const padding = Math.min(size * 0.72, width / 16)
  ctx.save()
  ctx.font = "600 " + size + "px system-ui, sans-serif"
  ctx.textBaseline = "middle"
  const w = Math.min(width - 2 * margin, Math.ceil(ctx.measureText(text).width + padding * 2))
  const h = Math.min(size * 2.12, height - 2 * margin)
  ctx.fillStyle = "rgba(14, 24, 39, .85)"
  ctx.beginPath()
  ctx.roundRect(margin, height - margin - h, w, h, size * 0.48)
  ctx.fill()
  ctx.fillStyle = "#fff"
  ctx.fillText(text, margin + padding, height - margin - h / 2, w - 2 * padding)
  ctx.restore()
}

export function snapshot(canvas: HTMLCanvasElement, twin: Twin, room = false) {
  const output = document.createElement("canvas")
  output.width = canvas.width
  output.height = canvas.height
  const ctx = output.getContext("2d")
  if (!ctx) throw new Error("Couldn't create a snapshot. Try a smaller window.")
  ctx.fillStyle = "#f5f6fa"
  ctx.fillRect(0, 0, output.width, output.height)
  ctx.drawImage(canvas, 0, 0)
  const label = caption(twin, room)
  if (label) stamp(ctx, label)
  return new Promise<Blob>((resolve, reject) =>
    output.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Snapshot failed."))), "image/png"),
  )
}
