import type { Twin } from "../types"
import type { Appointment } from "./calendar"
import { assetsOf, ordersOf, addDays, priorityWeight, isoDay } from "./records"

export type Target = {
  view: "assets" | "work" | "quality"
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
