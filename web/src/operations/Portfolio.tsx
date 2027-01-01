import { useMemo, useState } from "react"
import { Boxes, ClipboardList, Clock3, ChevronRight, AlertTriangle, Search } from "lucide-react"
import { Modal } from "../ui"
import type { Twin } from "../types"
import { dayLabel, isoDay } from "./records"
import { portfolio, buckets, type Target } from "./portfolio"
import "./portfolio.css"

type View = "work" | "equipment" | "late" | "findings"
interface Props {
  twins: Twin[]
  close: () => void
  open: (twin: Twin, target: Target) => void
}
export function Portfolio({ twins, open, close }: Props) {
  const hasSites = twins.some((t) => !t.sample && t.status === "ready")
  const [samples, setSamples] = useState(!hasSites)
  const [view, setView] = useState<View>("work")
  const [query, setQuery] = useState("")
  const [limit, setLimit] = useState(40)
  const today = isoDay()
  const { jobs, ready, equipment, findings } = useMemo(
    () => portfolio(twins, samples, today),
    [twins, samples, today],
  )
  const late = jobs.filter((j) => j.bucket === "late")
  const stats = [
    ["work", ClipboardList, "Open work", jobs.length],
    ["late", Clock3, "Overdue", late.length],
    ["findings", AlertTriangle, "Unassigned fixes", findings.length],
    ["equipment", Boxes, "Assets", equipment.length],
  ] as const
  const matches = (...parts: string[]) =>
    parts.join(" ").toLowerCase().includes(query.trim().toLowerCase())
  const assets = equipment.filter(({ twin, pin }) =>
    matches(twin.name, pin.label, pin.asset.tag, pin.asset.zone, pin.asset.owner, pin.asset.system),
  )
  const queue = (view === "findings" ? findings : view === "late" ? late : jobs).filter(
    ({ twin, pin, order }) =>
      matches(
        twin.name,
        pin.label,
        pin.asset.tag,
        pin.asset.zone,
        order.title,
        order.assignee,
        order.resolution,
      ),
  )
  const count = view === "equipment" ? assets.length : queue.length
  return (
    <Modal
      className="opsModal portfolio"
      title="Portfolio"
      description={
        (samples ? "Sample workspace" : "Your workspace") +
        " · " +
        ready.length +
        " ready " +
        (ready.length === 1 ? "twin" : "twins")
      }
      close={close}
    >
      <div className="opsStats">
        {stats.map(([key, Icon, name, n]) => (
          <button
            key={key}
            aria-pressed={view === key}
            className={n && (key === "late" || key === "findings") ? "attention" : ""}
            onClick={() => {
              setView(key)
              setLimit(40)
            }}
          >
            <Icon />
            <span>{name}</span>
            <b>{n}</b>
          </button>
        ))}
      </div>
      <div className="opsBar">
        <label className="opsSearch">
          <Search />
          <input
            aria-label="Search portfolio"
            placeholder="Search sites, tags or people"
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setLimit(40)
            }}
          />
        </label>
        {hasSites && (
          <select
            aria-label="Portfolio scope"
            value={samples ? "demo" : "sites"}
            onChange={(e) => {
              setSamples(e.target.value === "demo")
              setQuery("")
              setLimit(40)
            }}
          >
            <option value="sites">My workspace</option>
            <option value="demo">Samples</option>
          </select>
        )}
      </div>
      {view === "findings" && (
        <p className="helper">Closed orders marked for follow-up without a linked corrective order.</p>
      )}
      <div className="portfolioRows">
        {view === "equipment"
          ? assets.slice(0, limit).map(({ twin, pin }) => (
              <button
                key={twin.id + ":" + pin.id}
                onClick={() => open(twin, { view: "assets", query: pin.asset.tag })}
              >
                <span>
                  <b>
                    {pin.asset.tag} · {pin.label}
                  </b>
                  <small>{[twin.name, pin.asset.zone].filter(Boolean).join(" · ")}</small>
                </span>
                <span>
                  {pin.asset.system}
                  <small>{pin.asset.owner || "Unassigned"}</small>
                </span>
                <em className={"priority level-" + pin.asset.criticality}>{pin.asset.criticality}</em>
                <ChevronRight />
              </button>
            ))
          : queue.slice(0, limit).map(({ twin, pin, order }) => (
              <button
                key={twin.id + ":" + order.id}
                onClick={() => open(twin, { view: "work", orderId: order.id })}
              >
                <span>
                  <b>{order.title}</b>
                  <small>
                    {twin.name} · {pin.asset.tag} · {order.assignee || "Unassigned"}
                  </small>
                </span>
                <span className={order.status !== "closed" && order.due < today ? "pastDue" : ""}>
                  {dayLabel(order.due)}
                  <small>
                    {order.status === "closed"
                      ? "Follow-up needed"
                      : order.due < today
                        ? buckets.late
                        : order.due === today
                          ? buckets.today
                          : order.status === "active"
                            ? "In progress"
                            : "Open"}
                  </small>
                </span>
                <em className={"priority level-" + order.priority}>{order.priority}</em>
                <ChevronRight />
              </button>
            ))}
      </div>
      {!count && (
        <div className="opsEmpty">
          <Search />
          <b>{query ? "No matching records" : "No records in this view"}</b>
          <p>Try a different view or open a twin to add equipment and work orders.</p>
        </div>
      )}
      {count > limit && (
        <button className="textButton" onClick={() => setLimit((n) => n + 40)}>
          Show more · {count - limit} left
        </button>
      )}
      <p className="helper">
        {samples
          ? "These sample records stay separate from your projects."
          : "Includes your own and shared twins. Access follows each project’s role."}
      </p>
    </Modal>
  )
}
