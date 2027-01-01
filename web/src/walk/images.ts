import { picture, type Twin } from "../types"
import { jpegSize } from "../backup/jpeg"
import type { Room } from "./rooms"

export const roomPhoto = (twin: Twin, room: Room) =>
  room.jpeg
    ? "data:image/jpeg;base64," + room.jpeg
    : room.source === null
      ? ""
      : picture(twin, room.source, true)

export function proportions(twin: Twin, room: Room) {
  const info = room.jpeg
    ? jpegSize(Uint8Array.from(atob(room.jpeg), (c) => c.charCodeAt(0)))
    : room.source !== null
      ? twin.photos[room.source]
      : null
  return info ? info.width / info.height : 0
}

export const canSurround = (ratio: number) => ratio >= 1.93 && ratio <= 2.07

export type Pixels = HTMLImageElement | HTMLCanvasElement
// Export only the decoded pixels. Reduce resolution after the initial quality
// pass when a photograph has too much detail for the project's storage budget.
export function encodeRoomPhoto(
  image: Pixels,
  width: number,
  height: number,
  canvas: HTMLCanvasElement,
) {
  if (!width || !height || width * height > 64_000_000)
    throw new Error("Choose an image under 64 megapixels.")
  const ctx = canvas.getContext("2d", { alpha: false })
  if (!ctx) throw new Error("This device could not read the image.")
  let size = Math.min(1, 2048 / Math.max(width, height))
  for (let i = 0; i < 8; i++) {
    const w = Math.round(width * size),
      h = Math.round(height * size)
    if (Math.min(w, h) < 64) break
    canvas.width = w
    canvas.height = h
    ctx.fillStyle = "#faf8f2"
    ctx.fillRect(0, 0, w, h)
    ctx.imageSmoothingQuality = "high"
    ctx.drawImage(image, 0, 0, w, h)
    const encoded = canvas.toDataURL("image/jpeg", Math.max(0.73, 0.89 - i * 0.044))
    if (encoded.startsWith("data:image/jpeg;base64,") && encoded.length <= 600023)
      return encoded.slice(23)
    size *= 0.82
  }
  throw new Error("Use a larger image or a less detailed crop. Keep each side at least 64 pixels.")
}

export async function prepareRoomPhoto(file: File) {
  if (!/^image\/(jpeg|webp|png)$/i.test(file.type) || file.size > 32 * 1024 ** 2)
    throw new Error("Choose a JPG, PNG or WebP up to 32 MB.")
  const url = URL.createObjectURL(file),
    image = new Image(),
    canvas = document.createElement("canvas")
  try {
    image.src = url
    await image.decode().catch(() => {
      throw new Error("The browser couldn't open this photo. Try a different file.")
    })
    return encodeRoomPhoto(image, image.naturalWidth, image.naturalHeight, canvas)
  } finally {
    URL.revokeObjectURL(url)
    image.removeAttribute("src")
    canvas.width = canvas.height = 1
  }
}
