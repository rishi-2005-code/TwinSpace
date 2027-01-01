import { onDevice, localLinks } from "./browser/urls"

export type Vec = [number, number, number]
export const categories = [
  "Industrial",
  "Residential",
  "Commercial",
  "Public",
  "Interior",
  "Other",
] as const
export type Category = (typeof categories)[number]
export type Photo = { id: number; width: number; height: number }
export type Pose = { id: number; position: Vec; direction: Vec; up: Vec; fov: number; aspect: number }
export type Result = {
  mode: "depth" | "multi" | "example"
  registered: number
  tracks: number
  error: number | null
  cameras: Pose[]
  faces: number
  points: number
  bounds: [Vec, Vec]
  note: string | null
  seconds: number
  size: number
}
export type Pin = {
  id: string
  kind: "pin"
  a: Vec
  label: string
  body: string
  state: "info" | "check" | "done" | "sensor"
  unit: string
  low: number | null
  high: number | null
}
export type Measurement = { id: string; kind: "distance"; a: Vec; b: Vec; label: string }
export type Mark = Pin | Measurement
export type Studio = { marks: Mark[]; scale: number | null; unit: "m" | "ft" }
export type Twin = {
  id: string
  name: string
  category: Category
  status: "processing" | "ready" | "queued" | "failed" | "cancelled"
  stage: string
  progress: number
  error: string | null
  photos: Photo[]
  created: number
  updated: number
  result: Result | null
  studio: Studio
  revision: number
  sample?: boolean
}
export type Workspace = { username: string | null; projects: Twin[] }
export type Change = Partial<Pick<Twin, "name" | "category" | "studio">>
export type Reading = { time: number; value: number }
export type Sensors = Record<string, { connected: boolean; history: Reading[] }>
export type Tool = "orbit" | "pan" | "pin" | "measure" | "scale"
export type Mode = "model" | "points" | "wireframe"
export type Section = { axis: "x" | "y" | "z"; value: number; flipped: boolean }
export type Layers = { grid: boolean; pins: boolean; shadows: boolean; cameras: boolean }
export const distance = (a: Vec, b: Vec) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
export const formatDistance = (m: Measurement, s: Studio) => {
  let d = distance(m.a, m.b)
  if (s.scale === null) return d.toFixed(2) + " units"
  d *= s.scale
  return s.unit === "m" ? d.toFixed(2) + " m" : (d / 0.3048).toFixed(2) + " ft"
}
export const working = (t: Twin) => t.status === "processing" || t.status === "queued"
export const asset = (p: Twin, name: "model.glb" | "cloud.ply") =>
  onDevice && !p.sample
    ? (localLinks(p.id)?.[name === "model.glb" ? "glb" : "ply"] ?? "")
    : (p.sample ? "/samples/" + p.id : "/api/projects/" + p.id + "/files/output") + "/" + name
export const picture = (p: Twin, id = 0, full = false) =>
  p.sample
    ? "/samples/" + p.id + "/cover.webp"
    : onDevice
      ? (localLinks(p.id)?.images[id]?.[full ? "full" : "thumb"] ?? "")
      : "/api/projects/" +
        p.id +
        "/files/" +
        (full ? "images" : "thumbs") +
        "/" +
        String(id).padStart(3, "0") +
        ".jpg"
export const uuid = () =>
  typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : Array.from(crypto.getRandomValues(new Uint32Array(4)))
        .map((n) => n.toString(16))
        .join("")
export const titleFile = (p: Twin) =>
  p.name
    .replace(/[^\p{L}\p{N} _-]/gu, "")
    .trim()
    .replaceAll(" ", "-") || "TwinSpace"
export const saveFile = (blob: Blob, name: string) => {
  const url = URL.createObjectURL(blob)
  const link = document.createElement("a")
  link.href = url
  link.download = name
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 10000)
}
export const niceError = (error: unknown) =>
  error instanceof Error ? error.message : "Unexpected error. Please retry."
export const date = (ms: number) =>
  new Date(ms).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })
