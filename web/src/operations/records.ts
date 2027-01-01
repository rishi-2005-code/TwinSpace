import {
  uuid,
  type AssetPin,
  type Twin,
  type Order,
  type Asset,
  type Studio,
  type Pin,
  type Reading,
  type Sensors,
  type Mark,
} from "../types"

export const orderStates = { open: "Open", active: "In progress", closed: "Closed" }
export const outcomes = { passed: "Passed", repaired: "Repaired", attention: "Follow-up needed" }
export const priorityWeight = { low: 0, normal: 1, high: 2, critical: 3 }
export const isoDay = (date = new Date()) =>
  [
    String(date.getFullYear()).padStart(4, "0"),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-")
export function addDays(date: string, days: number) {
  const start = new Date(date + "T12:00:00")
  start.setDate(start.getDate() + days)
  return isoDay(start)
}
export const dayLabel = (date: string) =>
  new Date(date + "T12:00:00").toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  })
export const assetsOf = (s: Studio) =>
  s.marks.filter((p): p is AssetPin => p.kind === "pin" && !!p.asset)
export const ordersOf = (s: Studio) =>
  assetsOf(s)
    .flatMap((pin) => pin.asset.orders.map((order) => ({ pin, order })))
    .sort(
      (a, b) =>
        Number(a.order.status === "closed") - Number(b.order.status === "closed") ||
        a.order.due.localeCompare(b.order.due) ||
        priorityWeight[b.order.priority] - priorityWeight[a.order.priority],
    )
export const isLate = (o: Order, today = isoDay()) => o.status !== "closed" && o.due < today
export const isAlarm = (pin: Pin, value: number) =>
  (pin.low !== null && value < pin.low) || (pin.high !== null && value > pin.high)
export const isStale = (pin: Pin, last: Reading, now = Date.now()) =>
  !!pin.staleMinutes && now - last.time > pin.staleMinutes * 60000
export function condition(pin: Pin, readings: Sensors, now = Date.now()) {
  const last = readings[pin.id]?.history.at(-1)
  const alarm = !!last && isAlarm(pin, last.value),
    stale = !!last && isStale(pin, last, now)
  return {
    last,
    alarm,
    stale,
    label: !last
      ? "No reading"
      : stale && alarm
        ? "Stale · Out of range"
        : stale
          ? "Stale"
          : alarm
            ? "Out of range"
            : pin.low !== null || pin.high !== null
              ? "In range"
              : "Recorded",
  }
}
export const nextDue = (pin: AssetPin) =>
  pin.asset.orders
    .filter((o) => o.status !== "closed")
    .map((o) => o.due)
    .sort()[0]
export function newAsset(): Asset {
  return { tag: "", system: "Mechanical", zone: "", owner: "", criticality: "normal", orders: [] }
}
export const validTag = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,39}$/
export function validateAsset(asset: Asset, studio: Studio, id: string) {
  if (!validTag.test(asset.tag))
    throw new Error(
      "Use up to 40 letters, digits, dots, dashes, slashes or underscores for the asset tag. Begin with a letter or digit.",
    )
  if (assetsOf(studio).some((p) => p.id !== id && p.asset.tag.toUpperCase() === asset.tag.toUpperCase()))
    throw new Error("That asset tag is already used on this twin.")
}
export function newOrder(pin: AssetPin): Order {
  return {
    id: uuid(),
    title: "",
    due: isoDay(),
    priority: pin.asset.criticality,
    assignee: pin.asset.owner,
    status: "open",
    created: Date.now(),
    finished: null,
    result: null,
    resolution: "",
    interval: 0,
  }
}
export function inspectOrder(order: Order) {
  const checks = order.checks ?? []
  return {
    total: checks.length,
    answered: checks.filter((c) => c.state !== "pending").length,
    failed: checks.filter((c) => c.state === "failed"),
  }
}

export function validateInspection(order: Order) {
  const checks = order.checks ?? []
  if (checks.length > 12 || new Set(checks.map((c) => c.id)).size !== checks.length)
    throw new Error("Use up to 12 unique inspection items.")
  for (const c of checks) {
    if (!c.label.trim() || c.label.length > 80)
      throw new Error("Give each inspection item a short label.")
    if (c.note.length > 240) throw new Error("Limit each inspection note to 240 characters.")
  }
  if (order.status === "closed") {
    const { total, answered, failed } = inspectOrder(order)
    if (total !== answered) throw new Error("Complete every inspection item before closing.")
    if (failed.some((c) => !c.note.trim())) throw new Error("Describe the finding on each failed item.")
    if (failed.length && order.result !== "attention")
      throw new Error("Select Follow-up needed for failed items.")
  }
}
export function validateLinks(orders: Order[]) {
  const eligible = new Set<string>()
  for (const o of orders) {
    if (o.followUpOf && !eligible.delete(o.followUpOf))
      throw new Error("This order needs a unique earlier finding on the same asset.")
    if (o.result === "attention") eligible.add(o.id)
  }
}
export function correctiveDraft(pin: AssetPin, parent: Order): Order {
  const title = parent.title.replace(/^Follow-up · /, "")
  return {
    ...newOrder(pin),
    title: ("Follow-up · " + title).slice(0, 80),
    priority: parent.priority,
    assignee: parent.assignee || pin.asset.owner,
    followUpOf: parent.id,
  }
}
export function orderChange(studio: Studio, pinId: string, order: Order): Studio {
  const pin = assetsOf(studio).find((p) => p.id === pinId)
  if (!pin) throw new Error("Choose an asset on this twin.")
  const old = pin.asset.orders.find((o) => o.id === order.id)
  if (old?.status === "closed") throw new Error("This order is already closed.")
  if (!order.title.trim() || order.title.length > 80) throw new Error("Enter a work order title.")
  if (
    order.due.startsWith("0000") ||
    !/^\d{4}-\d\d-\d\d$/.test(order.due) ||
    addDays(order.due, 0) !== order.due
  )
    throw new Error("Choose a valid due date.")
  if (!Number.isInteger(order.interval) || order.interval < 0 || order.interval > 3650)
    throw new Error("Use an interval of 0 to 3,650 days.")
  if (old && (old.followUpOf ?? null) !== (order.followUpOf ?? null))
    throw new Error("Corrective work cannot be relinked.")
  validateInspection(order)
  const next = {
    ...order,
    checks: order.checks?.map((c) => ({ ...c, label: c.label.trim(), note: c.note.trim() })),
    title: order.title.trim(),
    assignee: order.assignee.trim(),
    resolution: order.resolution.trim(),
  }
  const orders = old
    ? pin.asset.orders.map((o) => (o.id === order.id ? next : o))
    : [...pin.asset.orders, next]
  if (next.status !== "closed" && (next.finished !== null || next.result !== null || next.resolution))
    throw new Error("Completion details require a closed work order.")
  if (old?.status === "active" && next.status === "open")
    throw new Error("This order is already in progress.")
  if (next.status === "closed") {
    if (!next.result || !next.resolution || !next.finished || next.finished < next.created)
      throw new Error("Record the outcome and a completion note.")
    if (next.interval > 0) {
      const due = addDays(isoDay(new Date(next.finished)), next.interval)
      orders.push({
        ...next,
        status: "open",
        created: next.finished,
        followUpOf: null,
        checks: next.checks?.map((c) => ({ ...c, id: uuid(), state: "pending" as const, note: "" })),
        id: uuid(),
        due,
        finished: null,
        result: null,
        resolution: "",
      })
    }
  }
  validateLinks(orders)
  if (orders.length > 250 || ordersOf(studio).length + orders.length - pin.asset.orders.length > 500)
    throw new Error("This register is full. Export the service records before starting a new twin.")
  return {
    ...studio,
    marks: studio.marks.map((m): Mark =>
      m.id === pin.id ? { ...pin, asset: { ...pin.asset, orders } } : m,
    ),
  }
}
export function summary(twin: Twin, sensors: Sensors) {
  const assets = assetsOf(twin.studio),
    orders = ordersOf(twin.studio)
  const devices = twin.studio.marks.filter((m): m is Pin => m.kind === "pin" && m.state === "sensor")
  const open = orders.filter(({ order }) => order.status !== "closed"),
    overdue = open.filter(({ order }) => isLate(order))
  const alerts = devices.filter((pin) => {
    const { alarm, stale } = condition(pin, sensors)
    return alarm || stale
  })
  return { assets, orders, open, overdue, devices, alerts }
}
