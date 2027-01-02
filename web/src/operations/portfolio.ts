import type { PlantFilter } from "./SiteOverview"
import type { Twin } from "../types"
import type { Appointment } from "./calendar"
import { assetsOf, ordersOf, addDays, priorityWeight, isoDay } from "./records"

export type Target = {
  view: "assets" | "work" | "quality" | "overview" | "sensors"
  plant?: PlantFilter
  filter?: string
  query?: string
  orderId?: string
}
export type Bucket = "late" | "today" | "week" | "later"
export const buckets = { late: "Overdue", today: "Today", week: "Next 7 days", later: "Later" }
export type Job = Appointment & { bucket: Bucket }

export function portfolio(twins: Twin[], examples: boolean, today = isoDay()) {
  const ready = twins.filter((t) => !!t.sample === examples && t.status === "ready")
  const week = addDays(today, 7)
  const equipment = ready.flatMap((twin) => assetsOf(twin.studio).map((pin) => ({ twin, pin })))
  const jobs: Job[] = []
  const findings: Appointment[] = []
  for (const twin of ready) {
    const orders = ordersOf(twin.studio)
    const followed = new Set(orders.map(({ order }) => order.followUpOf).filter(Boolean))
    for (const { pin, order } of orders) {
      if (order.status === "closed") {
        if (order.result === "attention" && !followed.has(order.id)) findings.push({ twin, pin, order })
        continue
      }
      const due = order.due
      const bucket = due < today ? "late" : due === today ? "today" : due <= week ? "week" : "later"
      jobs.push({ twin, pin, order, bucket })
    }
  }
  jobs.sort(
    (a, b) =>
      a.order.due.localeCompare(b.order.due) ||
      priorityWeight[b.order.priority] - priorityWeight[a.order.priority] ||
      a.twin.name.localeCompare(b.twin.name),
  )
  return { ready, equipment, jobs, findings }
}

export type Selection = { site?: string; person?: string; priority?: string; when?: string }
export function within(job: Appointment | Job, filter: Selection) {
  const { order, twin } = job
  return (
    (!filter.site || filter.site === twin.id) &&
    (filter.person === undefined || filter.person === order.assignee.trim()) &&
    (!filter.priority || filter.priority === order.priority) &&
    (!filter.when || ("bucket" in job && job.bucket === filter.when))
  )
}

export function assignments(jobs: Job[]) {
  const byName = new Map<
    string,
    { late: number; today: number; week: number; later: number; total: number }
  >()
  for (const job of jobs) {
    const label = job.order.assignee.trim()
    const numbers = byName.get(label) ?? { late: 0, today: 0, week: 0, later: 0, total: 0 }
    numbers[job.bucket]++
    numbers.total++
    byName.set(label, numbers)
  }
  return Array.from(byName, ([name, counts]) => ({ name, ...counts })).sort(
    (a, b) => b.late - a.late || b.total - a.total || a.name.localeCompare(b.name),
  )
}

export function workExport(rows: Appointment[]) {
  return {
    heading: "Portfolio work",
    labels: [
      "Data",
      "Site",
      "Site ID",
      "Tag",
      "Zone",
      "Work required",
      "Status",
      "Priority",
      "Assigned to",
      "Due",
      "Outcome",
      "Resolution",
      "Order ID",
      "Follow-up of",
    ],
    rows: rows.map(({ twin, pin, order }) => [
      twin.sample ? "sample" : "workspace",
      twin.name,
      twin.id,
      pin.asset.tag,
      pin.asset.zone,
      order.title,
      order.status,
      order.priority,
      order.assignee,
      order.due,
      order.result,
      order.resolution,
      order.id,
      order.followUpOf,
    ]),
  }
}

export function assetExport(rows: Pick<Appointment, "pin" | "twin">[]) {
  return {
    heading: "Portfolio assets",
    labels: [
      "Data",
      "Site",
      "Site ID",
      "Tag",
      "Asset",
      "Zone",
      "System",
      "Criticality",
      "Responsible",
      "Open orders",
      "Pin ID",
    ],
    rows: rows.map(({ twin, pin }) => [
      twin.sample ? "sample" : "workspace",
      twin.name,
      twin.id,
      pin.asset.tag,
      pin.label,
      pin.asset.zone,
      pin.asset.system,
      pin.asset.criticality,
      pin.asset.owner,
      pin.asset.orders.filter((o) => o.status !== "closed").length,
      pin.id,
    ]),
  }
}
