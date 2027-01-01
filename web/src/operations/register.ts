import { systems, priorities, uuid, type Twin, type Studio, type AssetPin, type Vec } from "../types"
import { assetsOf, newAsset, validTag } from "./records"
import { parseSheet } from "./csv"

export const headings = [
  "Tag",
  "Asset",
  "System",
  "Zone",
  "Criticality",
  "Responsible",
  "Next due",
  "Model XYZ",
  "Notes",
]
export interface Proposal {
  line: number
  placed?: boolean
  before?: AssetPin
  draft: Omit<AssetPin, "a">
  at: Vec | null
  changes: string[]
  action: "create" | "update" | "unchanged"
}
export interface RegisterPlan {
  id: string
  revision: number
  base: Studio
  rows: Proposal[]
  errors: { line: number; message: string }[]
}
function choice<T extends string>(options: readonly T[], raw: string, label: string): T {
  const value = options.find((v) => v.toLowerCase() === raw.toLowerCase())
  if (!value) throw new Error(label + " must be one of " + options.join(", ") + ".")
  return value
}
function point(twin: Twin, source: string, previous?: Vec): Vec | null {
  if (!source) return previous ?? null
  const parts = source.split("/").map((x) => x.trim())
  if (
    parts.length !== 3 ||
    parts.some((x) => !/^[-+]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(x) || Math.abs(Number(x)) > 100)
  )
    throw new Error("Use three model coordinates separated by / or leave Model XYZ blank.")
  const at = parts.map(Number) as Vec
  if (previous) {
    if (at.some((n, i) => Math.abs(n - previous[i]) > 0.000051))
      throw new Error(
        "An existing tag has a different position. Verify the site or omit Model XYZ to retain its location.",
      )
    return previous
  }
  const bounds = twin.result?.bounds
  if (!bounds || at.some((n, i) => n < bounds[0][i] - 0.000051 || n > bounds[1][i] + 0.000051))
    throw new Error("Point falls outside the model bounds. Leave Model XYZ blank to place it in 3D.")
  return at
}

export function reviewRegister(twin: Twin, source: string): RegisterPlan {
  if (twin.role === "viewer" || twin.status !== "ready")
    throw new Error("Choose a completed twin with edit access.")
  const [header, ...data] = parseSheet(source)
  const fields = header.fields.map((name) =>
    choice(headings, name.trim() || "?", "Column " + name.slice(0, 30)),
  )
  if (new Set(fields).size !== fields.length) throw new Error("Use each register heading only once.")
  if (!fields.includes("Tag")) throw new Error("Include a Tag column to identify each asset.")
  const map = new Map(assetsOf(twin.studio).map((p) => [p.asset.tag.toUpperCase(), p]))
  const seen = new Map<string, number>()
  const rows: Proposal[] = [],
    errors: RegisterPlan["errors"] = []
  let total = twin.studio.marks.length
  for (const row of data) {
    try {
      if (row.fields.length !== fields.length) throw new Error("Column count differs from the header.")
      const cell = (key: string, fallback = "", max = 80) => {
        const index = fields.indexOf(key)
        if (index < 0) return fallback
        let raw = row.fields[index]
        // Reverse the spreadsheet-escaping prefix on our own exports, never evaluate it.
        if (/^'(?:[\s\u0000-\u001f]*[=+@-]|[\t\r\n])/.test(raw)) raw = raw.slice(1)
        const v = key === "Notes" ? raw : raw.trim()
        if (v.length > max) throw new Error(key + " exceeds " + max + " characters.")
        return v
      }
      const tag = cell("Tag", "", 40)
      if (!validTag.test(tag))
        throw new Error(
          "Tag must begin with a letter or digit and use letters, digits, dash, dot, underscore or slash.",
        )
      const key = tag.toUpperCase()
      if (seen.has(key)) throw new Error("Repeated tag " + tag + " from line " + seen.get(key) + ".")
      seen.set(key, row.line)
      const before = map.get(key)
      const old = before?.asset ?? newAsset()
      const label = cell("Asset", before?.label)
      if (!label) throw new Error("Enter an asset name in the Asset column.")
      const at = point(twin, cell("Model XYZ", "", 120), before?.a)
      const asset = {
        ...old,
        tag: old.tag || tag,
        system: choice(systems, cell("System", old.system), "System"),
        owner: cell("Responsible", old.owner),
        criticality: choice(priorities, cell("Criticality", old.criticality), "Criticality"),
        zone: cell("Zone", old.zone),
      }
      const draft: Proposal["draft"] = {
        ...(before ?? { kind: "pin", id: uuid(), state: "info", unit: "", low: null, high: null }),
        asset,
        label,
        body: cell("Notes", before?.body, 1500),
      }
      const changes = [
        before?.label !== draft.label ? "Asset" : "",
        before?.body !== draft.body ? "Notes" : "",
        old.zone !== asset.zone ? "Zone" : "",
        old.owner !== asset.owner ? "Responsible" : "",
        old.system !== asset.system ? "System" : "",
        old.criticality !== asset.criticality ? "Criticality" : "",
      ].filter(Boolean)
      if (!before && ++total > 250) throw new Error("This twin would exceed 250 annotations.")
      rows.push({
        line: row.line,
        before,
        draft,
        at,
        changes,
        action: !before ? "create" : changes.length ? "update" : "unchanged",
      })
    } catch (e) {
      errors.push({ line: row.line, message: e instanceof Error ? e.message : "Invalid data." })
    }
  }
  return { id: twin.id, revision: twin.revision, base: twin.studio, errors, rows }
}

export function totals(plan: RegisterPlan) {
  const count = { create: 0, update: 0, unchanged: 0, missing: 0 }
  for (const row of plan.rows) {
    count[row.action]++
    if (!row.at) count.missing++
  }
  return count
}

export function applyRegister(twin: Twin, plan: RegisterPlan): Studio {
  if (twin.role === "viewer" || twin.status !== "ready") throw new Error("Editing is unavailable.")
  if (twin.id !== plan.id || twin.revision !== plan.revision || twin.studio !== plan.base)
    throw new Error("The twin changed since preview. Review the CSV again.")
  if (plan.errors.length) throw new Error("Resolve every CSV issue before saving.")
  const edits = new Map<string, AssetPin>(),
    added: AssetPin[] = []
  for (const row of plan.rows) {
    if (row.action === "unchanged") continue
    if (!row.at || row.at.length !== 3 || row.at.some((n) => !Number.isFinite(n) || Math.abs(n) > 100))
      throw new Error("Locate every new asset on the model.")
    const pin: AssetPin = { ...row.draft, a: row.at }
    if (row.action === "create") added.push(pin)
    else edits.set(pin.id, pin)
  }
  const marks = [...twin.studio.marks.map((m) => edits.get(m.id) ?? m), ...added]
  if (marks.length > 250 || new Set(marks.map((m) => m.id)).size !== marks.length)
    throw new Error("Review annotation capacity and identifiers.")
  return { ...twin.studio, marks }
}

// Only unsited new rows can be positioned in the viewer. Existing tags keep their anchors.
export function placeNext(plan: RegisterPlan, at: Vec): RegisterPlan {
  const index = plan.rows.findIndex((r) => r.action === "create" && !r.at)
  if (plan.errors.length || index < 0) return plan
  if (at.some((n) => !Number.isFinite(n) || Math.abs(n) > 100))
    throw new Error("Choose a point closer to the model.")
  return { ...plan, rows: plan.rows.map((r, i) => (i === index ? { ...r, at, placed: true } : r)) }
}
export function undoPosition(plan: RegisterPlan): RegisterPlan {
  let index = plan.rows.length - 1
  while (index >= 0 && !plan.rows[index].placed) index--
  if (index < 0) return plan
  return {
    ...plan,
    rows: plan.rows.map((r, i) => (i === index ? { ...r, at: null, placed: false } : r)),
  }
}
export function temporaryPins(plan: RegisterPlan): AssetPin[] {
  return plan.rows.flatMap((r) => (r.action === "create" && r.at ? [{ ...r.draft, a: r.at }] : []))
}
