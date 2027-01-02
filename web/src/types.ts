import type { Room } from "./walk/rooms"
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
export const systems = [
  "Mechanical",
  "Electrical",
  "HVAC",
  "Plumbing",
  "Structure",
  "Fire safety",
  "Controls",
  "Other",
] as const
export const priorities = ["low", "normal", "high", "critical"] as const
export type Priority = (typeof priorities)[number]
export type InspectionItem = {
  id: string
  label: string
  state: "pending" | "passed" | "failed" | "na"
  note: string
}
export type Order = {
  id: string
  title: string
  due: string
  assignee: string
  priority: Priority
  status: "open" | "active" | "closed"
  created: number
  finished: number | null
  result: "passed" | "repaired" | "attention" | null
  resolution: string
  interval: number
  followUpOf?: string | null
  checks?: InspectionItem[]
}
export type Asset = {
  tag: string
  system: (typeof systems)[number]
  zone: string
  owner: string
  criticality: Priority
  orders: Order[]
}
export type AssetPin = Pin & { asset: Asset }
export type Member = { username: string; role: "editor" | "viewer" }
export type Team = { owner: string | null; members: Member[] }
export type ActivityEntry = { id: number; time: number; actor: string; action: string; summary: string }
export type Pin = {
  asset?: Asset | null
  staleMinutes?: number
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
export type Measurement = {
  referenceMetres?: number | null
  id: string
  kind: "distance"
  a: Vec
  b: Vec
  label: string
}
export type Area = { id: string; kind: "area"; label: string; a: Vec; points: Vec[] }
export type Mark = Pin | Measurement | Area
export type Orbit = { position: Vec; target: Vec; up: Vec; fov: number; aspect: number }
export type SavedView = {
  id: string
  name: string
  camera: Orbit
  section: Section | null
  layers: Layers
  mode: Mode
}
export type Studio = {
  rooms?: Room[]
  views?: SavedView[]
  marks: Mark[]
  scale: number | null
  unit: "m" | "ft"
}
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
  role?: "owner" | "editor" | "viewer"
}
export type Workspace = {
  policy?: { registration: boolean; guestBuilds: boolean }
  username: string | null
  projects: Twin[]
}
export type Change = Partial<Pick<Twin, "name" | "category" | "studio">>
export type Reading = {
  time: number
  received?: number
  value: number
  source?: "manual" | "device" | "import" | "unknown"
}
export type Sensors = Record<string, { connected: boolean; history: Reading[] }>
export type Tool = "orbit" | "pan" | "pin" | "measure" | "scale" | "area"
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
