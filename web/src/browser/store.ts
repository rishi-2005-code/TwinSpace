import {
  type Shift,
  type ShiftInput,
  type ShiftPage,
  lineKey,
  overlaps,
  seal,
  acknowledge,
} from "../operations/shifts"
import { applyReadings, type ReadingBatch } from "../operations/telemetry"
import { openDB, type DBSchema } from "idb"
import { ApiError } from "../api"
import {
  categories,
  uuid,
  niceError,
  working,
  type Change,
  type Sensors,
  type Twin,
  type Workspace,
} from "../types"
import { attach, release, localLinks } from "./urls"
import type { Build, Message } from "./common"

type PhotoData = { full: Blob; thumb: Blob; hash: string; width: number; height: number }
type Files = { images: PhotoData[]; glb?: Blob; ply?: Blob }
type Project = Twin & { attempt: string }
type LedgerRow = { pid: string; line: string; value: Shift; received?: string }
const ledgerRow = (pid: string, value: Shift): LedgerRow => ({
  pid,
  line: lineKey(value.input.line),
  value,
  ...(value.receipt ? { received: pid } : {}),
})
const range = (pid: string) => IDBKeyRange.bound([pid, 1], [pid, Number.MAX_SAFE_INTEGER])
interface Database extends DBSchema {
  shifts: {
    key: [string, number]
    value: LedgerRow
    indexes: { "by-id": [string, string]; "by-line": [string, string, number]; received: string }
  }
  projects: { key: string; value: Project }
  files: { key: string; value: Files }
  readings: { key: string; value: Sensors }
}

const db = new Promise<import("idb").IDBPDatabase<Database>>((resolve, reject) => {
  const connection = openDB<Database>("twinspace-studio", 2, {
    upgrade(database, oldVersion) {
      if (oldVersion < 1) {
        database.createObjectStore("projects", { keyPath: "id" })
        database.createObjectStore("files")
        database.createObjectStore("readings")
      }
      if (oldVersion < 2) {
        const ledger = database.createObjectStore("shifts", { keyPath: ["pid", "value.sequence"] })
        ledger.createIndex("by-id", ["pid", "value.input.id"], { unique: true })
        ledger.createIndex("by-line", ["pid", "line", "value.input.end"])
        ledger.createIndex("received", "received")
      }
    },
    blocked() {
      reject(new Error("Close older TwinSpace tabs and refresh to upgrade your local workspace."))
    },
    blocking() {
      void connection.then((db) => db.close())
    },
  })
  connection.then(resolve, () =>
    reject(new Error("Enable site storage in your browser to create and reopen twins.")),
  )
})
const missing = () => new ApiError(404, "This project is no longer on this device.")
const quota = (error: unknown) => error instanceof DOMException && error.name === "QuotaExceededError"
const storageMessage =
  "There isn’t enough browser storage. Export and delete old projects or try fewer photos."
const scheduled = new Map<string, () => void>()
const changes = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel("twinspace-builds") : null
changes?.addEventListener("message", (e) => {
  if (typeof e.data === "string") scheduled.get(e.data)?.()
})

async function loadFiles(id: string) {
  const files = await (await db).get("files", id)
  if (!files) throw missing()
  return files
}
async function hydrate(project: Project) {
  const current = localLinks(project.id)
  if (!current || (!current.glb && project.status === "ready"))
    attach(project.id, await loadFiles(project.id))
  if (working(project)) schedule(project)
  return project
}

export async function workspace(): Promise<Workspace> {
  const all = await (await db).getAll("projects")
  all.sort((a, b) => b.created - a.created)
  const projects = await Promise.all(all.map(hydrate))
  return { username: null, projects }
}
export async function get(id: string): Promise<Twin> {
  const p = await (await db).get("projects", id)
  if (!p) throw missing()
  return hydrate(p)
}

// Serialize a job's last state transition and its output files. An old worker
// cannot finish over a cancelled, deleted or retried build, even in another tab.
async function update(job: Project, fields: Partial<Twin>, output?: Build) {
  const connection = await db
  const tx = connection.transaction(output ? ["projects", "files"] : ["projects"], "readwrite")
  const projects = tx.objectStore("projects")
  const current = await projects.get(job.id)
  if (!current || current.attempt !== job.attempt || !working(current)) return false
  if (output) {
    const files = tx.objectStore("files")
    const existing = await files.get(job.id)
    if (!existing) throw missing()
    await files.put({ ...existing, glb: output.glb, ply: output.ply }, job.id)
  }
  await projects.put({ ...current, ...fields, updated: Date.now() })
  await tx.done
  return true
}

async function run(job: Project, signal: AbortSignal) {
  if (signal.aborted) return
  if (!(await update(job, { status: "processing", progress: 1, stage: "Starting on this device" })))
    return
  const files = await loadFiles(job.id)
  if (signal.aborted) return
  const worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" })
  try {
    const output = await new Promise<Build | null>((resolve, reject) => {
      signal.addEventListener("abort", () => resolve(null), { once: true })
      worker.onerror = (e) =>
        reject(
          new Error(
            e.message || "The reconstruction engine could not start. Refresh the page and retry.",
          ),
        )
      worker.onmessageerror = () =>
        reject(new Error("This browser could not read the model. Try fewer images."))
      worker.onmessage = (event: MessageEvent<Message>) => {
        const message = event.data
        if ("error" in message) reject(new Error(message.error))
        else if ("done" in message) resolve(message.done)
        else
          void update(job, message).then((active) => {
            if (!active) resolve(null)
          }, reject)
      }
      worker.postMessage(files.images.map((img) => img.full))
    })
    if (output && !signal.aborted)
      await update(
        job,
        { status: "ready", stage: "Ready", progress: 100, result: output.result, error: null },
        output,
      )
  } finally {
    worker.terminate()
  }
}

// The browser releases this cross-tab lock automatically when a page closes.
// A saved unfinished project can then be restarted by another open tab.
let queue = Promise.resolve()
function schedule(job: Project) {
  if (scheduled.has(job.attempt)) return
  const controller = new AbortController()
  scheduled.set(job.attempt, () => controller.abort())
  const execute = () => run(job, controller.signal)
  const begin = () =>
    navigator.locks ? navigator.locks.request("twinspace-reconstruction", execute) : execute()
  queue = queue
    .then(begin)
    .catch(async (error) => {
      const message = quota(error) ? storageMessage : niceError(error)
      await update(job, { status: "failed", stage: "Stopped", error: message })
    })
    .catch((error) => console.error("Could not save build state", error))
    .finally(() => scheduled.delete(job.attempt))
}

function stop(attempt: string) {
  scheduled.get(attempt)?.()
  changes?.postMessage(attempt)
}
export async function job(id: string, action: "retry" | "cancel"): Promise<Twin> {
  const tx = (await db).transaction("projects", "readwrite")
  const p = await tx.store.get(id)
  if (!p) throw missing()
  if (action === "cancel" ? !working(p) : p.status !== "failed" && p.status !== "cancelled")
    return hydrate(p)
  const next: Project = {
    ...p,
    updated: Date.now(),
    error: null,
    attempt: uuid(),
    progress: 0,
    ...(action === "cancel"
      ? { status: "cancelled", stage: "Cancelled" }
      : { status: "queued", stage: "Waiting to start" }),
  }
  await tx.store.put(next)
  await tx.done
  stop(p.attempt)
  return hydrate(next)
}

export async function remove(id: string) {
  const tx = (await db).transaction(["projects", "files", "readings", "shifts"], "readwrite")
  const project = await tx.objectStore("projects").get(id)
  await Promise.all([
    tx.objectStore("projects").delete(id),
    tx.objectStore("files").delete(id),
    tx.objectStore("readings").delete(id),
    tx.objectStore("shifts").delete(range(id)),
    tx.done,
  ])
  if (project) stop(project.attempt)
  release(id)
}

export async function edit(project: Twin, change: Change): Promise<Twin> {
  const tx = (await db).transaction(["projects", "readings"], "readwrite")
  const store = tx.objectStore("projects")
  const p = await store.get(project.id)
  if (!p) throw missing()
  if (project.revision !== p.revision)
    throw new ApiError(409, "This twin was changed in another tab. Reopen it before editing.")
  if (change.studio) {
    const readings = tx.objectStore("readings")
    const history = await readings.get(p.id)
    if (history) {
      for (const pin of change.studio.marks) {
        if (pin.kind !== "pin" || pin.state !== "sensor" || !history[pin.id]?.history.length) continue
        const before = p.studio.marks.find((m) => m.id === pin.id)
        if (before?.kind === "pin" && pin.unit !== before.unit)
          throw new ApiError(409, "This sensor already has readings. Use a new sensor for another unit.")
      }
      const active = new Set(
        change.studio.marks.filter((m) => m.kind === "pin" && m.state === "sensor").map((m) => m.id),
      )
      for (const id of Object.keys(history)) if (!active.has(id)) delete history[id]
      await readings.put(history, p.id)
    }
  }
  const next = { ...p, ...change, revision: p.revision + 1, updated: Date.now() }
  await store.put(next)
  await tx.done
  return next
}

export async function sensors(id: string): Promise<Sensors> {
  return (await (await db).get("readings", id)) ?? {}
}
export async function importReadings(pid: string, batch: ReadingBatch) {
  const tx = (await db).transaction(["projects", "readings"], "readwrite")
  const p = await tx.objectStore("projects").get(pid)
  if (!p) throw missing()
  const store = tx.objectStore("readings")
  const existing = (await store.get(pid)) ?? {}
  const { next, result } = applyReadings(p, existing, batch)
  await store.put(next, pid)
  await tx.done
  return result
}

export async function record(pid: string, id: string, value: number) {
  if (!Number.isFinite(value) || Math.abs(value) > 1e12)
    throw new Error("Use a reading between −10¹² and 10¹².")
  const tx = (await db).transaction(["projects", "readings"], "readwrite")
  const p = await tx.objectStore("projects").get(pid)
  if (!p || !p.studio.marks.some((m) => m.id === id && m.kind === "pin" && m.state === "sensor"))
    throw missing()
  const store = tx.objectStore("readings")
  const all = (await store.get(pid)) ?? {}
  const readings = all[id]?.history ?? []
  const time = Date.now()
  if ((readings.at(-1)?.time ?? 0) >= time)
    throw new Error("A newer reading exists. Check the clock before retrying.")
  readings.push({ value, time, source: "manual" })
  all[id] = { connected: false, history: readings.slice(-1000) }
  await store.put(all, pid)
  await tx.done
}

async function prepare(file: File, verified = false): Promise<PhotoData> {
  if (!file.size || file.size > 32 * 1024 * 1024) throw new Error("Choose images up to 32 MB each.")
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error(
      "This browser could not read " + file.name + ". Convert it to JPEG or PNG and try again.",
    )
  })
  try {
    const { width: w, height: h } = bitmap
    if (Math.min(w, h) < 128 || w * h > 66000000 || Math.max(w, h) / Math.min(w, h) > 6)
      throw new Error(
        "Choose a standard photo at least 128 pixels on each side and up to 66 megapixels.",
      )
    const resize = async (edge: number, quality: number) => {
      const scale = Math.min(1, edge / Math.max(w, h)),
        width = Math.max(1, Math.round(w * scale)),
        height = Math.max(1, Math.round(h * scale))
      const canvas = new OffscreenCanvas(width, height)
      const ctx = canvas.getContext("2d", { alpha: false })
      if (!ctx)
        throw new Error("This browser cannot prepare photos. Use a current version of Chrome or Safari.")
      ctx.imageSmoothingQuality = "high"
      ctx.drawImage(bitmap, 0, 0, width, height)
      const blob = await canvas.convertToBlob({ type: "image/jpeg", quality })
      canvas.width = canvas.height = 1
      return { width, height, blob }
    }
    // Canvas re-encoding applies EXIF orientation and drops location metadata.
    const {
      width,
      height,
      blob: full,
    } = verified ? { width: w, height: h, blob: file } : await resize(1800, 0.95)
    const { blob: thumb } = await resize(384, 0.84)
    const bytes = await crypto.subtle.digest("SHA-256", await full.arrayBuffer())
    const hash = Array.from(new Uint8Array(bytes), (v) => v.toString(16).padStart(2, "0")).join("")
    return { full, thumb, hash, width, height }
  } finally {
    bitmap.close()
  }
}
export async function upload(
  form: FormData,
  progress: (pct: number) => void,
  signal: AbortSignal,
): Promise<Twin> {
  if (
    typeof OffscreenCanvas === "undefined" ||
    typeof Worker === "undefined" ||
    !crypto.subtle ||
    typeof createImageBitmap === "undefined"
  )
    throw new Error(
      "Use TwinSpace over HTTPS with a current version of Chrome, Edge, Firefox or Safari.",
    )
  const name = String(form.get("name") || "Untitled twin")
    .trim()
    .slice(0, 80)
  const category = categories.find((x) => x === form.get("category")) ?? "Other"
  const source = form.get("source")
  const images: PhotoData[] = []
  if (source) {
    const previous = await loadFiles(String(source))
    const keep: number[] = JSON.parse(String(form.get("retain")))
    for (const k of keep) if (previous.images[k]) images.push(previous.images[k])
  }
  const files = form.getAll("photos") as File[]
  if (
    images.length + files.length > 80 ||
    files.reduce((size, f) => size + f.size, 0) > 512 * 1024 * 1024
  )
    throw new Error("Choose up to 80 photos totalling 512 MB or less.")
  const hashes = new Set(images.map((i) => i.hash))
  for (const [i, file] of files.entries()) {
    if (signal.aborted) throw new Error("Cancelled.")
    const image = await prepare(file)
    if (!hashes.has(image.hash)) {
      images.push(image)
      hashes.add(image.hash)
    }
    progress(Math.round((100 * (i + 1)) / files.length))
  }
  if (signal.aborted) throw new Error("Cancelled.")
  if (!images.length) throw new Error("Add at least one photo.")
  const project: Project = {
    id: uuid(),
    name,
    category,
    attempt: uuid(),
    created: Date.now(),
    updated: Date.now(),
    photos: images.map(({ width, height }, id) => ({ width, height, id })),
    result: null,
    error: null,
    status: "queued",
    progress: 0,
    stage: "Waiting to start",
    studio: { scale: null, unit: "m", marks: [], views: [], rooms: [] },
    revision: 0,
  }
  try {
    const tx = (await db).transaction(["projects", "files"], "readwrite")
    await Promise.all([
      tx.objectStore("projects").add(project),
      tx.objectStore("files").add({ images }, project.id),
      tx.done,
    ])
  } catch (error) {
    if (quota(error)) throw new Error(storageMessage)
    throw error
  }
  attach(project.id, { images })
  schedule(project)
  return project
}

// A restore is a new private object with a fresh ID and no attached devices.
// Finish all parsing and decoding before the single database transaction.
export async function restore(file: File): Promise<Twin> {
  const { readArchive } = await import("../backup/format")
  const { project, sensors, shifts: entries, glb, ply, photos } = await readArchive(file)
  const images: PhotoData[] = []
  for (const [i, full] of photos.entries()) {
    const image = await prepare(
      new File([full], "Photo " + (i + 1) + ".jpg", { type: "image/jpeg" }),
      true,
    )
    if (image.width !== project.photos[i].width || image.height !== project.photos[i].height)
      throw new Error("Photo dimensions do not match this backup.")
    images.push(image)
  }
  const twin: Project = {
    ...project,
    name: project.name.slice(0, 69) + " · Restored",
    id: uuid(),
    attempt: uuid(),
    created: Date.now(),
    updated: Date.now(),
    status: "ready",
    revision: 0,
    stage: "Ready",
    progress: 100,
    error: null,
  }
  const files = { images, glb, ply }
  try {
    const tx = (await db).transaction(["projects", "files", "readings", "shifts"], "readwrite")
    await Promise.all([
      tx.objectStore("projects").add(twin),
      tx.objectStore("files").add(files, twin.id),
      tx.objectStore("readings").add(sensors, twin.id),
      ...entries.map((value) => tx.objectStore("shifts").add(ledgerRow(twin.id, value))),
      tx.done,
    ])
  } catch (error) {
    if (quota(error)) throw new Error(storageMessage)
    throw error
  }
  attach(twin.id, files)
  return twin
}

// A separate store keeps long histories out of the project and the model save path.
export async function shifts(pid: string, before = 0): Promise<ShiftPage> {
  const tx = (await db).transaction(["projects", "shifts"])
  if (!(await tx.objectStore("projects").getKey(pid))) throw missing()
  const store = tx.objectStore("shifts")
  const total = await store.count(range(pid))
  const version = total + (await store.index("received").count(pid))
  const ceiling = Math.min(before || total + 1, total + 1)
  const items: Shift[] = []
  if (ceiling > 1) {
    let cursor = await store.openCursor(IDBKeyRange.bound([pid, 1], [pid, ceiling], false, true), "prev")
    while (cursor && items.length < 50) {
      items.push(cursor.value.value)
      cursor = await cursor.continue()
    }
  }
  const oldest = items.at(-1)?.sequence ?? 0
  return { total, version, items, before: oldest > 1 ? oldest : null }
}
export async function handover(pid: string, input: ShiftInput): Promise<Shift> {
  const tx = (await db).transaction(["projects", "readings", "shifts"], "readwrite")
  const project = await tx.objectStore("projects").get(pid)
  if (!project) throw missing()
  const store = tx.objectStore("shifts")
  const existing = await store.index("by-id").get([pid, input.id])
  if (existing) {
    if (JSON.stringify(input) === JSON.stringify(existing.value.input)) return existing.value
    throw new Error("This shift ID was already used. Refresh the shift log.")
  }
  const entry = seal(
    project,
    (await tx.objectStore("readings").get(pid)) ?? {},
    input,
    1 + (await store.count(range(pid))),
  )
  const key = [pid, lineKey(input.line)]
  let cursor = await store
    .index("by-line")
    .openCursor(IDBKeyRange.bound([...key, input.start], [...key, input.end + 86400000], true))
  while (cursor) {
    if (overlaps(cursor.value.value.input, input))
      throw new Error("Another shift overlaps this time on the same line.")
    cursor = await cursor.continue()
  }
  await store.add(ledgerRow(pid, entry))
  await tx.done
  return entry
}
export async function receiveShift(pid: string, sid: string, name: string): Promise<Shift> {
  const tx = (await db).transaction("shifts", "readwrite")
  const row = await tx.store.index("by-id").get([pid, sid])
  if (!row) throw new Error("Handover not found. Refresh the log.")
  const entry = acknowledge(row.value, name)
  await tx.store.put(ledgerRow(pid, entry))
  await tx.done
  return entry
}
