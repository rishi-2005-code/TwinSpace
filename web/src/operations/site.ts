import { type Twin, type Pin, type Order, type Sensors, type Priority, type AssetPin } from "../types"
import { condition, inspectOrder, isoDay, isLate, priorityWeight } from "./records"

export const statusNames = {
  attention: "Attention",
  review: "Review",
  planned: "Scheduled",
  clear: "No open flags",
}
export type Status = keyof typeof statusNames
export const statuses = Object.keys(statusNames) as Status[]
export type Station = {
  pin: Pin
  tag: string
  priority: Priority
  status: Status
  concerns: string[]
  work: Order[]
  findings: Order[]
  late: Order[]
  failed: Order[]
  sensor: ReturnType<typeof condition> | null
  unavailable: boolean
}
export const assetOf = (s: Station) => (s.pin.asset ? (s.pin as AssetPin) : undefined)
export const needsReview = (s: Station) => s.status === "attention" || s.status === "review"
export const actionOf = (s: Station) => s.failed[0] ?? s.late[0] ?? s.findings[0] ?? s.work[0]

function compare(a: Order, b: Order) {
  return (
    a.due.localeCompare(b.due) ||
    priorityWeight[b.priority] - priorityWeight[a.priority] ||
    a.id.localeCompare(b.id)
  )
}

// Derive a single queue from live pins, work and observations. A completed
// inspection stays visible as a finding until it has an actual corrective ticket.
export function siteStations(
  twin: Twin,
  sensors: Sensors,
  issue = false,
  now = Date.now(),
  today = isoDay(new Date(now)),
): Station[] {
  const list: Station[] = []
  for (const pin of twin.studio.marks) {
    if (pin.kind !== "pin" || !(pin.asset || pin.state === "sensor" || pin.state === "check")) continue
    const orders = pin.asset?.orders ?? []
    const followed = new Set(orders.map((o) => o.followUpOf).filter(Boolean))
    const findings = orders
      .filter((o) => o.status === "closed" && o.result === "attention" && !followed.has(o.id))
      .sort(compare)
    const work = orders.filter((o) => o.status !== "closed").sort(compare)
    const failed = work.filter((o) => inspectOrder(o).failed.length)
    const late = work.filter((o) => isLate(o, today))
    const due = work.filter((o) => o.due === today)
    const critical = work.filter((o) => o.priority === "critical")
    const sensor = pin.state === "sensor" ? condition(pin, sensors, now) : null
    const unavailable = !!sensor && issue
    const warnings: string[] = []
    if (sensor?.alarm)
      warnings.push((sensor.stale || issue ? "Last value" : "Reading") + " outside limits")
    if (failed.length) warnings.push("Failed inspection checks")
    if (findings.length) warnings.push("Corrective work needed")
    if (late.length) warnings.push(late.length + " overdue")
    if (critical.length) warnings.push("Critical work open")
    const concerns = [...warnings]
    if (unavailable) concerns.push("Feed unavailable")
    else if (sensor?.stale) concerns.push("Stale reading")
    else if (sensor && !sensor.last) concerns.push("No reading")
    if (pin.state === "check") concerns.push("Inspection requested")
    if (due.length) concerns.push(due.length + " due today")
    if (work.some((o) => !o.assignee.trim())) concerns.push("Unassigned work")
    const status: Status = warnings.length
      ? "attention"
      : concerns.length
        ? "review"
        : work.length
          ? "planned"
          : "clear"
    const priority = work.reduce<Priority>(
      (p, o) => (priorityWeight[o.priority] > priorityWeight[p] ? o.priority : p),
      pin.asset?.criticality ?? "normal",
    )
    list.push({
      pin,
      tag: pin.asset?.tag ?? pin.label,
      status,
      priority,
      concerns,
      work,
      findings,
      failed,
      late,
      sensor,
      unavailable,
    })
  }
  return list.sort(
    (a, b) =>
      statuses.indexOf(a.status) - statuses.indexOf(b.status) ||
      priorityWeight[b.priority] - priorityWeight[a.priority] ||
      (a.work[0]?.due ?? "~").localeCompare(b.work[0]?.due ?? "~") ||
      a.tag.localeCompare(b.tag) ||
      a.pin.id.localeCompare(b.pin.id),
  )
}

export function filterStations(
  rows: Station[],
  query: string,
  status: Status | "flagged" | "" = "",
  zone = "",
) {
  const parts = query.toLowerCase().trim().split(/\s+/)
  return rows.filter((s) => {
    if (status === "flagged" ? !needsReview(s) : status && s.status !== status) return false
    const a = s.pin.asset
    if (zone && a?.zone !== zone) return false
    const target = [
      s.tag,
      s.pin.label,
      a?.zone,
      a?.owner,
      a?.system,
      s.priority,
      s.pin.body,
      ...s.concerns,
      ...s.work.flatMap((o) => [o.assignee, o.title]),
    ]
      .join(" ")
      .toLowerCase()
    return parts.every((term) => target.includes(term))
  })
}

export function stationSheet(twin: Twin, stations: Station[], now = Date.now()) {
  return {
    heading: "Inspection round",
    labels: [
      "Site",
      "Data",
      "As of UTC",
      "Tag",
      "Location",
      "Zone",
      "System",
      "Status",
      "Reason",
      "Priority",
      "Responsible",
      "Open work",
      "Overdue",
      "Unlinked findings",
      "Next action",
      "Due",
      "Assignee",
      "Latest reading",
      "Unit",
      "Observed UTC",
      "Source",
      "Feed",
      "Pin ID",
    ],
    rows: stations.map((s) => {
      const order = actionOf(s),
        a = s.pin.asset,
        r = s.sensor?.last
      return [
        twin.name,
        twin.sample ? "Sample" : "Project",
        new Date(now).toISOString(),
        a?.tag,
        s.pin.label,
        a?.zone,
        a?.system,
        statusNames[s.status],
        s.concerns.join(" / "),
        s.priority,
        a?.owner,
        s.work.length,
        s.late.length,
        s.findings.length,
        order?.title,
        order?.status === "closed" ? null : order?.due,
        order?.assignee,
        r?.value,
        s.sensor ? s.pin.unit : null,
        r ? new Date(r.time).toISOString() : null,
        r ? (twin.sample ? "illustrative" : (r.source ?? "unknown")) : null,
        s.unavailable ? "Refresh failed" : s.sensor?.label,
        s.pin.id,
      ]
    }),
  }
}

export type Round = { ids: string[]; first: string }
// Keep the itinerary stable while readings and work change. Start at the
// chosen pin, wrap once and skip pins no longer available on the project.
export function itinerary(stations: Station[], round: Round) {
  const indexed = new Map(stations.map((s) => [s.pin.id, s]))
  const ids = Array.from(new Set(round.ids))
  const offset = Math.max(0, ids.indexOf(round.first))
  return [...ids.slice(offset), ...ids.slice(0, offset)].flatMap((id) => {
    const s = indexed.get(id)
    return s ? [s] : []
  })
}
