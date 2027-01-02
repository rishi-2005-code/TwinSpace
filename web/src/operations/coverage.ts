import { campusFor, campusNote } from "../campuses"
import type { Twin } from "../types"

// Camera positions around the bounding-box center, independent of model scale.
// The bearing gap is a capture diagnostic for exteriors, not a completeness score.
export function coverage(twin: Twin) {
  const r = twin.result!
  const cameras = r.mode === "multi" ? r.cameras : []
  const [a, b] = r.bounds
  const cx = (a[0] + b[0]) * 0.5,
    cz = (a[2] + b[2]) * 0.5
  const headings = cameras
    .map((c) => (Math.atan2(c.position[2] - cz, c.position[0] - cx) * 180) / Math.PI)
    .sort((p, q) => p - q)
  const gap =
    headings.length > 1
      ? Math.round(Math.max(...headings.map((a, i) => (headings[i + 1] ?? headings[0] + 360) - a)))
      : null
  const ids = new Set(cameras.map((c) => c.id))
  const missing =
    r.mode === "multi" ? twin.photos.filter((p) => !ids.has(p.id)).map((p) => p.id + 1) : []
  const notes: string[] = []
  if (campusFor(twin)) notes.push(campusNote)
  else if (twin.sample)
    notes.push("This is a designed sample. Build the practice photos to inspect real camera alignment.")
  else if (r.mode === "depth")
    notes.push(
      "Only the first view provides depth. Walk around the subject with about 70% overlap to recover more sides.",
    )
  else {
    if (missing.length)
      notes.push(
        "Add overlapping frames near unaligned photos " +
          missing.slice(0, 10).join(", ") +
          (missing.length > 10 ? " and others." : "."),
      )
    if (gap !== null && gap >= 100)
      notes.push(
        "Most cameras are on one side. For an exterior, add views around the far side where safe.",
      )
    if (r.error !== null && r.error >= 1.5)
      notes.push(
        "Landmark projections differ by over 1.5 pixels on average. Check for blur and lens changes.",
      )
    if (!notes.length)
      notes.push("Inspect roofs, corners, glass and obscured equipment for gaps in the wireframe.")
  }
  if (twin.studio.scale === null)
    notes.push("Set a known distance before using dimensions. Check an independent length on site.")
  return { gap, missing, cameras, notes }
}

export function photoConcern(pixels: Uint8ClampedArray, w: number, h: number) {
  const gray = new Float32Array(w * h)
  let dark = 0,
    light = 0,
    mean = 0
  for (let i = 0; i < gray.length; i++) {
    const l = pixels[4 * i] * 0.299 + pixels[4 * i + 1] * 0.587 + pixels[4 * i + 2] * 0.114
    gray[i] = l
    mean += l
    if (l < 22) dark++
    if (l > 245) light++
  }
  mean /= gray.length
  if (dark / gray.length > 0.58 || mean < 32) return "Very dark"
  if (light / gray.length > 0.68 || mean > 237) return "Very bright"
  let energy = 0,
    variance = 0
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x
      variance += (gray[i] - mean) ** 2
      energy += (4 * gray[i] - gray[i - 1] - gray[i + 1] - gray[i + w] - gray[i - w]) ** 2
    }
  if (variance / gray.length < 130) return "Low contrast"
  if (energy / gray.length < 35) return "Soft detail"
  return ""
}
