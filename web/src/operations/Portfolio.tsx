import { useMemo, useState } from "react"
import { Boxes, ClipboardList, Clock3, ChevronRight, AlertTriangle, Search } from "lucide-react"
import { SiteReview } from "./SiteReview"
import { Modal } from "../ui"
import { saveCalendar } from "./calendar"
import { csv } from "./reports"
import { saveFile, priorities, type Twin } from "../types"
import { dayLabel, isoDay } from "./records"
import {
  assetExport,
  workExport,
  portfolio,
  assignments,
  within,
  buckets,
  type Selection,
  type Target,
} from "./portfolio"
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
  const [filter, setFilter] = useState<Selection>({})
  const refine = (change: Selection) => {
    setFilter({ ...filter, ...change })
    setLimit(40)
  }
  const team = assignments(jobs.filter((j) => within(j, { site: filter.site })))
  const late = jobs.filter((j) => j.bucket === "late")
  const stats = [
    ["work", ClipboardList, "Open work", jobs.length],
    ["late", Clock3, "Overdue", late.length],
    ["findings", AlertTriangle, "Unassigned fixes", findings.length],
    ["equipment", Boxes, "Assets", equipment.length],
  ] as const
  const matches = (...parts: string[]) =>
    parts.join(" ").toLowerCase().includes(query.trim().toLowerCase())
  const assets = equipment.filter(
    ({ twin, pin }) =>
      (!filter.site || twin.id === filter.site) &&
      matches(twin.name, pin.label, pin.asset.tag, pin.asset.zone, pin.asset.owner, pin.asset.system),
  )
  const queue = (view === "findings" ? findings : view === "late" ? late : jobs)
    .filter((j) => within(j, filter))
    .filter(({ twin, pin, order }) =>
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
              setFilter({ site: filter.site })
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
        {ready.length > 1 && (
          <select
            aria-label="Filter by site"
            value={filter.site ?? ""}
            onChange={(e) => {
              setFilter({ site: e.target.value })
              setLimit(40)
            }}
          >
            <option value="">All sites</option>
            {ready.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        )}
        {hasSites && (
          <select
            aria-label="Portfolio scope"
            value={samples ? "demo" : "sites"}
            onChange={(e) => {
              setFilter({})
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
      {(view === "work" || view === "late") && (
        <div className="opsBar assignmentFilters">
          <select
            aria-label="Filter by assignee"
            value={filter.person === undefined ? "*" : "=" + filter.person}
            onChange={(e) =>
              refine({ person: e.target.value === "*" ? undefined : e.target.value.slice(1) })
            }
          >
            <option value="*">All assignees</option>
            {team.map((t) => (
              <option key={t.name} value={"=" + t.name}>
                {t.name || "No assignee"} ({t.total})
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by priority"
            value={filter.priority ?? ""}
            onChange={(e) => refine({ priority: e.target.value })}
          >
            <option value="">All priorities</option>
            {priorities.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
          {view === "work" && (
            <select
              aria-label="Filter by due date"
              value={filter.when ?? ""}
              onChange={(e) => refine({ when: e.target.value })}
            >
              <option value="">Any due date</option>
              {Object.entries(buckets).map(([key, name]) => (
                <option key={key} value={key}>
                  {name}
                </option>
              ))}
            </select>
          )}
          <button
            className="textButton"
            onClick={() => {
              setFilter({})
              setQuery("")
              setLimit(40)
            }}
          >
            Clear filters
          </button>
        </div>
      )}
      {view === "work" && team.length > 0 && (
        <details className="workloads">
          <summary>
            Workload by assignee · {team.length} {team.length === 1 ? "group" : "groups"}
          </summary>
          <p>Open work by due date at the selected sites. Choose a count to filter the queue.</p>
          <div>
            <table>
              <thead>
                <tr>
                  <th>Assignee</th>
                  {Object.values(buckets).map((name) => (
                    <th key={name}>{name}</th>
                  ))}
                  <th>Total</th>
                </tr>
              </thead>
              <tbody>
                {team.map((t) => (
                  <tr key={t.name}>
                    <th scope="row">{t.name || "No assignee"}</th>
                    {(["late", "today", "week", "later", "total"] as const).map((b) => (
                      <td key={b}>
                        {t[b] ? (
                          <button
                            className={b}
                            aria-label={
                              (t.name || "No assignee") +
                              " · " +
                              (b === "total" ? "All" : buckets[b]) +
                              " · " +
                              t[b]
                            }
                            onClick={(e) => {
                              setFilter({
                                site: filter.site,
                                person: t.name,
                                when: b === "total" ? "" : b,
                              })
                              setQuery("")
                              setLimit(40)
                              const panel = e.currentTarget.closest("details")
                              if (panel) {
                                panel.open = false
                                panel.querySelector("summary")?.focus()
                              }
                            }}
                          >
                            {t[b]}
                          </button>
                        ) : (
                          "–"
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
      {view === "findings" && (
        <p className="helper">Closed orders marked for follow-up without a linked corrective order.</p>
      )}
      <div className="portfolioExport">
        <span role="status">
          {count} matching {count === 1 ? "record" : "records"}
        </span>
        <button
          className="textButton"
          disabled={!count}
          onClick={() => {
            const data = view === "equipment" ? assetExport(assets) : workExport(queue)
            saveFile(
              new Blob([csv(data)], { type: "text/csv;charset=utf-8" }),
              "TwinSpace-" + (samples ? "sample-" : "") + view + ".csv",
            )
          }}
        >
          Export CSV
        </button>
        {(view === "work" || view === "late") && (
          <button
            className="textButton"
            disabled={!queue.length}
            onClick={() => saveCalendar(queue, samples ? "TwinSpace-sample" : "TwinSpace-portfolio")}
          >
            Calendar · ICS
          </button>
        )}
      </div>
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
      <SiteReview sites={ready} open={(t) => open(t, { view: "quality" })} />
      <p className="helper">
        {samples
          ? "These sample records stay separate from your projects."
          : "Includes your own and shared twins. Access follows each project’s role."}
      </p>
    </Modal>
  )
}
