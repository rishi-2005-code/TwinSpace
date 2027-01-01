import { useEffect, useState } from "react"
import { photoConcern } from "../operations/coverage"
import type { Item } from "./files"

export type Preview = { url: string; issue: string; width: number; height: number }

async function inspect(file: File | string, signal: AbortSignal): Promise<Preview> {
  const img = new Image()
  const local = typeof file !== "string"
  const url = local ? URL.createObjectURL(file) : file
  const release = () => img.removeAttribute("src")
  signal.addEventListener("abort", release, { once: true })
  try {
    img.decoding = "async"
    img.src = url
    await img.decode()
    const width = img.naturalWidth,
      height = img.naturalHeight
    const factor = Math.min(1, 360 / Math.max(width, height))
    const canvas = document.createElement("canvas")
    const w = (canvas.width = Math.max(1, Math.round(width * factor)))
    const h = (canvas.height = Math.max(1, Math.round(height * factor)))
    const ctx = canvas.getContext("2d", { alpha: false })
    if (!ctx || signal.aborted) throw new Error()
    ctx.drawImage(img, 0, 0, w, h)
    const issue =
      Math.min(w, h) < 8 ? "Narrow image" : photoConcern(ctx.getImageData(0, 0, w, h).data, w, h)
    const preview = canvas.toDataURL("image/jpeg", 0.84)
    canvas.width = canvas.height = 1
    return { url: preview, width, height, issue }
  } catch {
    return { url: "", width: 0, height: 0, issue: "Preview unavailable" }
  } finally {
    signal.removeEventListener("abort", release)
    release()
    if (local) URL.revokeObjectURL(url)
  }
}

// Limit full-resolution decoding to one active frame. Keep small previews only,
// discarding removed entries and cancelling outstanding work on reorder or close.
export function usePreviews(items: Item[], paused: boolean) {
  const [previews, setPreviews] = useState<Record<number, Preview>>({})
  useEffect(() => {
    const controller = new AbortController()
    const live = new Set(items.map((item) => item.id))
    setPreviews((old) => Object.fromEntries(Object.entries(old).filter(([id]) => live.has(Number(id)))))
    async function process() {
      for (const item of items) {
        if (controller.signal.aborted) return
        if (previews[item.id]) continue
        const info = await inspect(item.file, controller.signal)
        if (!controller.signal.aborted) setPreviews((old) => ({ ...old, [item.id]: info }))
      }
    }
    if (!paused) void process()
    return () => controller.abort()
  }, [items, paused])
  return previews
}
