import {
  type Shift,
  type Production,
  losses,
  noLosses,
  shiftError,
  lineKey,
  overlaps,
} from "../operations/shifts"
import { furnishings, validateRooms, type Room } from "../walk/rooms"
import { jpegSize } from "./jpeg"
import {
  categories,
  priorities,
  systems,
  distance,
  type Twin,
  type SavedView,
  type Studio,
  type Mark,
  type Order,
  type Asset,
  type Vec,
  type Sensors,
  type Result,
} from "../types"
import { addDays, validTag, validateInspection, validateLinks } from "../operations/records"
import { polygon } from "../operations/geometry"

// A backup may come from outside this browser. Copy only well-formed fields.
// Never trust a project ID, permissions, API keys, URLs or status from the file.
export function check(ok: unknown, message = "This file contains invalid project data."): asserts ok {
  if (!ok) throw new Error(message)
}
function dict(raw: unknown) {
  check(raw !== null && typeof raw === "object" && !Array.isArray(raw))
  return raw as Record<string, unknown>
}
function list(raw: unknown, max: number, min = 0): unknown[] {
  check(Array.isArray(raw) && raw.length <= max && raw.length >= min)
  return raw
}
function str(v: unknown, max = 80, required = false) {
  check(typeof v === "string" && v.length <= max && (!required || v.trim().length > 0))
  return v
}
function id(v: unknown) {
  const key = str(v, 64, true)
  check(/^[A-Za-z0-9_-]+$/.test(key) && !(key in Object.prototype))
  return key
}
function num(v: unknown, min = -1e12, max = 1e12) {
  check(typeof v === "number" && v >= min && v <= max)
  return v
}
function int(v: unknown, max = Number.MAX_SAFE_INTEGER, min = 0) {
  const n = num(v, min, max)
  check(Number.isSafeInteger(n))
  return n
}
function time(v: unknown) {
  return int(v, 8640000000000000)
}
function vec(v: unknown, max = 100): Vec {
  const [x, y, z] = list(v, 3, 3)
  return [num(x, -max, max), num(y, -max, max), num(z, -max, max)]
}
function choice<const T extends string>(value: unknown, choices: readonly T[]): T {
  check(typeof value === "string" && choices.includes(value as T))
  return value as T
}
function order(raw: unknown): Order {
  const o = dict(raw),
    due = str(o.due, 10, true)
  check(/^\d{4}-\d\d-\d\d$/.test(due) && !due.startsWith("0000") && addDays(due, 0) === due)
  const created = time(o.created),
    finished = o.finished === null ? null : time(o.finished)
  const status = choice(o.status, ["open", "active", "closed"])
  const result = o.result === null ? null : choice(o.result, ["passed", "repaired", "attention"])
  const resolution = str(o.resolution, 800)
  check(
    status === "closed"
      ? result && resolution.trim() && finished !== null && finished >= created
      : result === null && !resolution && finished === null,
  )
  const record: Order = {
    followUpOf: o.followUpOf == null ? null : id(o.followUpOf),
    checks:
      o.checks === undefined
        ? undefined
        : list(o.checks, 12).map((raw) => {
            const check = dict(raw)
            return {
              id: id(check.id),
              label: str(check.label, 80, true),
              state: choice(check.state, ["pending", "passed", "failed", "na"]),
              note: str(check.note, 240),
            }
          }),
    id: id(o.id),
    title: str(o.title, 80, true),
    assignee: str(o.assignee),
    due,
    priority: choice(o.priority, priorities),
    status,
    created,
    finished,
    result,
    resolution,
    interval: int(o.interval, 3650),
  }
  if (o.checks === undefined) delete record.checks
  if (o.followUpOf === undefined) delete record.followUpOf
  validateInspection(record)
  return record
}
function equipment(raw: unknown): Asset {
  const a = dict(raw),
    tag = str(a.tag, 40, true)
  check(validTag.test(tag))
  const orders = list(a.orders, 250).map(order)
  validateLinks(orders)
  return {
    tag,
    system: choice(a.system, systems),
    zone: str(a.zone),
    owner: str(a.owner),
    criticality: choice(a.criticality, priorities),
    orders,
  }
}
function mark(raw: unknown): Mark {
  const m = dict(raw)
  const base = { id: id(m.id), label: str(m.label, 80, true), a: vec(m.a) }
  const kind = choice(m.kind, ["pin", "distance", "area"])
  if (kind === "distance") {
    const b = vec(m.b)
    check(distance(base.a, b) > 0)
    return {
      ...base,
      kind,
      b,
      ...(m.referenceMetres != null
        ? { referenceMetres: num(m.referenceMetres, Number.MIN_VALUE, 1e9) }
        : {}),
    }
  }
  if (kind === "area") {
    const points = list(m.points, 63, 2).map((p) => vec(p))
    check(!polygon([base.a, ...points]).error)
    return { ...base, kind, points }
  }
  const low = m.low == null ? null : num(m.low),
    high = m.high == null ? null : num(m.high)
  check(high === null || low === null || low < high)
  return {
    ...base,
    kind,
    body: str(m.body, 1500),
    state: choice(m.state, ["info", "check", "done", "sensor"]),
    unit: str(m.unit, 16),
    low,
    high,
    ...(m.staleMinutes != null ? { staleMinutes: int(m.staleMinutes, 525600) } : {}),
    ...(m.asset != null ? { asset: equipment(m.asset) } : {}),
  }
}
function flag(value: unknown) {
  check(typeof value === "boolean")
  return value
}
export function savedView(raw: unknown): SavedView {
  const v = dict(raw),
    cam = dict(v.camera),
    l = dict(v.layers),
    cut = v.section === null ? null : dict(v.section)
  const position = vec(cam.position, 1000),
    target = vec(cam.target, 1000),
    up = vec(cam.up, 1.01)
  const radius = distance(position, target),
    height = Math.hypot(...up)
  const axis = position.reduce((sum, a, i) => sum + (a - target[i]) * up[i], 0)
  check(
    radius >= 0.17 &&
      radius <= 500 &&
      height >= 0.99 &&
      height <= 1.01 &&
      Math.abs(axis) < 0.9999999999999 * radius * height,
    "Choose a less extreme camera angle.",
  )
  return {
    id: id(v.id),
    name: str(v.name, 80, true).trim(),
    mode: choice(v.mode, ["model", "points", "wireframe"]),
    section: cut
      ? {
          axis: choice(cut.axis, ["x", "y", "z"]),
          value: num(cut.value, 0, 1),
          flipped: flag(cut.flipped),
        }
      : null,
    camera: { position, target, up, fov: num(cam.fov, 1, 179), aspect: num(cam.aspect, 0.01, 100) },
    layers: {
      grid: flag(l.grid),
      shadows: flag(l.shadows),
      pins: flag(l.pins),
      cameras: flag(l.cameras),
    },
  }
}
function decodeRooms(values: unknown, photos: Twin["photos"]) {
  const entries = list(values, 24)
  const rooms: Room[] = entries.map((raw) => {
    const r = dict(raw)
    return {
      id: id(r.id),
      name: str(r.name, 60, true),
      use: choice(r.use, furnishings),
      width: num(r.width, 5, 14),
      depth: num(r.depth, 5, 14),
      source: r.source === null ? null : int(r.source, photos.length - 1),
      jpeg: r.jpeg === null ? null : str(r.jpeg, 600000, true),
      panorama: flag(r.panorama),
    }
  })
  if (rooms.length) validateRooms(rooms, photos.length)
  for (const room of rooms) {
    const image = room.jpeg
      ? jpegSize(Uint8Array.from(atob(room.jpeg), (c) => c.charCodeAt(0)))
      : room.source === null
        ? null
        : photos[room.source]
    if (image)
      check(
        Math.min(image.width, image.height) >= 64 &&
          (!room.panorama || Math.abs(image.width / image.height - 2) <= 0.07),
      )
  }
  return rooms
}
function studio(raw: unknown, photos: Twin["photos"]): Studio {
  const s = dict(raw)
  const marks = list(s.marks, 250).map(mark)
  const views = s.views === undefined ? [] : list(s.views, 24).map(savedView)
  check(new Set(views.map((v) => v.id)).size === views.length)
  const tags = new Set<string>(),
    orders = new Set<string>()
  check(new Set(marks.map((m) => m.id)).size === marks.length)
  for (const m of marks)
    if (m.kind === "pin" && m.asset) {
      const tag = m.asset.tag.toUpperCase()
      check(!tags.has(tag))
      tags.add(tag)
      for (const o of m.asset.orders) {
        check(!orders.has(o.id) && orders.size < 500)
        orders.add(o.id)
      }
    }
  return {
    ...(s.rooms === undefined ? {} : { rooms: decodeRooms(s.rooms, photos) }),
    views,
    marks,
    scale: s.scale === null ? null : num(s.scale, Number.MIN_VALUE, 1e7),
    unit: choice(s.unit, ["m", "ft"]),
  }
}
function result(raw: unknown, n: number): Result {
  const r = dict(raw)
  const mode = choice(r.mode, ["multi", "depth"])
  const cameras = list(r.cameras, n, 1).map((a) => {
    const c = dict(a),
      direction = vec(c.direction, 2),
      up = vec(c.up, 2)
    check(Math.abs(Math.hypot(...direction) - 1) < 0.01 && Math.abs(Math.hypot(...up) - 1) < 0.01)
    check(Math.abs(direction.reduce((sum, v, i) => sum + v * up[i], 0)) < 0.02)
    return {
      id: int(c.id, n - 1),
      position: vec(c.position, 1e5),
      direction,
      up,
      fov: num(c.fov, 0.01, 179.99),
      aspect: num(c.aspect, 0.1, 10),
    }
  })
  const [a, b] = list(r.bounds, 2, 2)
  const bounds: [Vec, Vec] = [vec(a), vec(b)]
  check(bounds[1].every((v, i) => v >= bounds[0][i]) && distance(...bounds) > 0)
  const registered = int(r.registered, n)
  check(new Set(cameras.map((c) => c.id)).size === cameras.length)
  check(mode === "multi" ? registered === cameras.length : registered === 0 && cameras.length === 1)
  return {
    mode,
    cameras,
    registered,
    tracks: int(r.tracks, 1e8),
    bounds,
    error: r.error === null ? null : num(r.error, 0),
    faces: int(r.faces, 12e6, 1),
    points: int(r.points, 8e6, 1),
    note: r.note === null ? null : str(r.note, 2048),
    seconds: num(r.seconds, 0),
    size: int(r.size, 256 * 1024 * 1024, 28),
  }
}
export type Snapshot = Pick<Twin, "name" | "category" | "studio" | "photos"> & { result: Result }
export function projectData(raw: unknown): Snapshot {
  const p = dict(raw)
  const photos = list(p.photos, 80, 1).map((v, i) => {
    const photo = dict(v)
    check(photo.id === i)
    return { id: i, width: int(photo.width, 2048, 128), height: int(photo.height, 2048, 128) }
  })
  return {
    name: str(p.name, 80, true),
    category: choice(p.category, categories),
    studio: studio(p.studio, photos),
    photos,
    result: result(p.result, photos.length),
  }
}
export function histories(raw: unknown, studio: Studio): Sensors {
  const values = dict(raw)
  const sensors: Sensors = {}
  for (const pin of studio.marks) {
    if (pin.kind !== "pin" || pin.state !== "sensor" || !Object.hasOwn(values, pin.id)) continue
    const history = list(dict(values[pin.id]).history, 1000).map((sample) => {
      const r = dict(sample)
      return {
        time: time(r.time),
        ...(r.received === undefined ? {} : { received: time(r.received) }),
        value: num(r.value),
        ...(r.source === undefined
          ? {}
          : { source: choice(r.source, ["manual", "device", "import", "unknown"]) }),
      }
    })
    sensors[pin.id] = { connected: false, history }
  }
  return sensors
}

function production(raw: unknown): Production | null {
  if (raw === null) return null
  const values = dict(raw),
    stops = dict(values.losses),
    minutes = { ...noLosses }
  for (const cause of losses) minutes[cause] = int(stops[cause], 1440)
  return {
    planned: int(values.planned, 1440, 1),
    cycle: num(values.cycle, Number.MIN_VALUE, 86400),
    total: int(values.total, 100000000),
    rejected: int(values.rejected, 100000000),
    losses: minutes,
  }
}
function handover(raw: unknown): Shift {
  const row = dict(raw),
    source = dict(row.input),
    snapshot = dict(row.snapshot),
    receipt = row.receipt === null ? null : dict(row.receipt)
  const stamp = int(row.time, 253402300799999)
  const input = {
    id: id(source.id),
    revision: int(source.revision),
    start: time(source.start),
    end: time(source.end),
    utcOffset: int(source.utcOffset, 840, -720),
    line: str(source.line, 80, true),
    fromTeam: str(source.fromTeam, 80, true),
    toTeam: str(source.toTeam, 80, true),
    notes: str(source.notes, 1600, true),
    production: production(source.production),
  }
  check(!shiftError(input, stamp))
  const stations = int(snapshot.stations, 250),
    open = int(snapshot.open, 500),
    flagged = int(snapshot.flagged, stations)
  const items = list(snapshot.items, 24).map((item) => {
    const r = dict(item),
      reading = r.reading === null ? null : dict(r.reading)
    const due = str(r.due, 10)
    check(!due || (/^\d{4}-\d\d-\d\d$/.test(due) && !due.startsWith("0000") && addDays(due, 0) === due))
    return {
      pin: id(r.pin),
      tag: str(r.tag, 80, true),
      label: str(r.label, 80, true),
      zone: str(r.zone),
      urgent: flag(r.urgent),
      reasons: list(r.reasons, 12, 1).map((reason) => str(reason, 80, true)),
      reading: reading
        ? { time: time(reading.time), value: num(reading.value), unit: str(reading.unit, 16) }
        : null,
      task: str(r.task),
      due,
      assignee: str(r.assignee),
    }
  })
  check(
    items.length === Math.min(24, flagged) &&
      new Set(items.map((item) => item.pin)).size === items.length,
  )
  return {
    sequence: int(row.sequence, Number.MAX_SAFE_INTEGER, 1),
    time: stamp,
    actor: str(row.actor, 80, true),
    input,
    snapshot: {
      stations,
      open,
      overdue: int(snapshot.overdue, open),
      findings: int(snapshot.findings, 500),
      alarms: int(snapshot.alarms, flagged),
      gaps: int(snapshot.gaps, flagged),
      flagged,
      items,
    },
    receipt: receipt
      ? {
          name: str(receipt.name, 80, true),
          actor: str(receipt.actor, 80, true),
          time: int(receipt.time, 253402300799999, stamp),
        }
      : null,
  }
}
export function shiftHistory(raw: unknown): Shift[] {
  if (raw === undefined) return []
  const items = list(raw, 50000)
    .map(handover)
    .sort((a, b) => b.sequence - a.sequence)
  const ids = new Set<string>(),
    lines = new Map<string, Shift[]>()
  for (const [i, row] of items.entries()) {
    check(!ids.has(row.input.id) && row.sequence === items.length - i)
    ids.add(row.input.id)
    const line = lineKey(row.input.line)
    if (!lines.has(line)) lines.set(line, [])
    lines.get(line)!.push(row)
  }
  for (const group of lines.values()) {
    group.sort((a, b) => a.input.start - b.input.start)
    for (let i = 1; i < group.length; i++) check(!overlaps(group[i - 1].input, group[i].input))
  }
  return items
}
