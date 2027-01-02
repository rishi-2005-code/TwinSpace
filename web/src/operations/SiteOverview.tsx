import { useEffect, useState } from "react"
import type { Group } from "three"
import {
  ChevronRight,
  ClipboardList,
  Crosshair,
  Download,
  MapPinned,
  Pencil,
  Plus,
  Route,
  Search,
} from "lucide-react"
import { type Twin, type Sensors, type Pin, saveFile, titleFile } from "../types"
import {
  actionOf,
  assetOf,
  filterStations,
  siteStations,
  stationSheet,
  statusNames,
  statuses,
  type Status,
} from "./site"
import { dayLabel } from "./records"
import { csv } from "./reports"
import { SitePlan } from "./SitePlan"
import { Signal } from "./Signal"
import type { WorkDraft } from "./OrderEditor"
import "./site.css"

export type PlantFilter = {
  selected?: string
  query: string
  zone: string
  status: Status | "flagged" | ""
}
export const wholeSite: PlantFilter = { query: "", zone: "", status: "" }
type Props = {
  twin: Twin
  sensors: Sensors
  issue: boolean
  source: Group | null
  manage: (work: WorkDraft) => void
  trend: (pin: Pin) => void
  locate: (p: Pin) => void
  edit: (p: Pin) => void
  add: () => void
  inspect: (ids: string[], first: string) => void
  filters: PlantFilter
  update: (v: PlantFilter) => void
}

export function SiteOverview({
  twin,
  sensors,
  issue,
  source,
  manage,
  trend,
  locate,
  edit,
  add,
  inspect,
  filters,
  update,
}: Props) {
  const [, tick] = useState(0)
  useEffect(() => {
    const timer = setInterval(() => tick((n) => n + 1), 30000)
    return () => clearInterval(timer)
  }, [])
  const list = siteStations(twin, sensors, issue)
  const rows = filterStations(list, filters.query, filters.status, filters.zone)
  const zones = Array.from(
    new Set(list.flatMap((s) => (s.pin.asset?.zone ? [s.pin.asset.zone] : []))),
  ).sort()
  const active = rows.find((s) => s.pin.id === filters.selected) ?? rows[0]
  const pin = active?.pin
  const asset = active && assetOf(active)
  const order = active && actionOf(active)
  const latest = active?.sensor?.last
  const canEdit = twin.role !== "viewer"
  const exportRows = () =>
    saveFile(
      new Blob([csv(stationSheet(twin, rows))], { type: "text/csv;charset=utf-8" }),
      titleFile(twin) + "-inspection-round.csv",
    )
  if (!list.length)
    return (
      <div className="opsEmpty">
        <MapPinned />
        <b>Set up your first inspection</b>
        <p>Place equipment and sensors on the model to see work, alerts and readings together.</p>
        {canEdit && (
          <button className="primary" onClick={add}>
            <Plus />
            Place asset
          </button>
        )}
      </div>
    )
  return (
    <>
      <div className="opsBar plantFilters">
        <label className="opsSearch">
          <Search />
          <input
            type="search"
            aria-label="Search equipment"
            placeholder="Search equipment or work"
            value={filters.query}
            onChange={(e) => update({ ...filters, query: e.target.value })}
          />
        </label>
        <select
          aria-label="Inspection status"
          value={filters.status}
          onChange={(e) => update({ ...filters, status: e.target.value as PlantFilter["status"] })}
        >
          <option value="">All statuses</option>
          <option value="flagged">All flags</option>
          {statuses.map((k) => (
            <option key={k} value={k}>
              {statusNames[k]}
            </option>
          ))}
        </select>
        {!!zones.length && (
          <select
            aria-label="Filter by zone"
            value={filters.zone}
            onChange={(e) => update({ ...filters, zone: e.target.value })}
          >
            <option value="">All zones</option>
            {zones.map((z) => (
              <option key={z}>{z}</option>
            ))}
          </select>
        )}
        <button className="secondary" onClick={exportRows} disabled={!active}>
          <Download />
          CSV
        </button>
        <button
          className="primary"
          onClick={() =>
            inspect(
              rows.map((s) => s.pin.id),
              active.pin.id,
            )
          }
          disabled={!active || !source}
        >
          <Route />
          Start round ({rows.length})
        </button>
      </div>
      {!active ? (
        <div className="opsEmpty">
          <b>No matching equipment</b>
          <button className="secondary" onClick={() => update(wholeSite)}>
            Clear filters
          </button>
        </div>
      ) : (
        <>
          <div className="plantOverview">
            <SitePlan
              twin={twin}
              source={source}
              stations={rows}
              active={active}
              select={(s) => update({ ...filters, selected: s.pin.id })}
            />
            <article className={"plantDetail flag-" + active.status} aria-label="Selected equipment">
              <header>
                <span className="plantStatus">{statusNames[active.status]}</span>
                <span>{pin.asset?.tag}</span>
              </header>
              <h3>{pin.label}</h3>
              <p>
                {[pin.asset?.zone, pin.asset?.system, pin.asset?.owner].filter(Boolean).join(" · ") ||
                  pin.body}
              </p>
              {!!active.concerns.length && (
                <div className="plantFlags">{active.concerns.join(" · ")}</div>
              )}
              {active.sensor && (
                <button
                  className="plantReading"
                  onClick={() => trend(pin)}
                  aria-label={"View trend for " + pin.label}
                >
                  <span>
                    <b>{latest ? latest.value + " " + pin.unit : "No data"}</b>
                    <small>
                      {twin.sample ? "Sample · " : ""}
                      {latest
                        ? new Date(latest.time).toLocaleString(undefined, {
                            month: "short",
                            day: "numeric",
                            hour: "numeric",
                            minute: "2-digit",
                          })
                        : "Open trend"}
                    </small>
                  </span>
                  {!issue ? <Signal pin={pin} sensors={sensors} /> : <span>Feed unavailable</span>}
                  <ChevronRight />
                </button>
              )}
              {asset && (order || canEdit) && (
                <button className="plantWork" onClick={() => manage({ pin: asset, order })}>
                  <ClipboardList />
                  <span>
                    <b>{order?.title ?? "New work order"}</b>
                    {order && (
                      <small>
                        {order.status === "closed" ? "Review finding" : "Due " + dayLabel(order.due)} ·{" "}
                        {order.assignee || "Unassigned"}
                      </small>
                    )}
                  </span>
                  <ChevronRight />
                </button>
              )}
              <footer>
                <button className="secondary" onClick={() => locate(pin)}>
                  <Crosshair />
                  Locate in 3D
                </button>
                {canEdit && (
                  <button className="secondary" onClick={() => edit(pin)}>
                    <Pencil />
                    Edit pin
                  </button>
                )}
              </footer>
            </article>
          </div>
          <div className="plantQueue" role="group" aria-label="Inspection list">
            {rows.map((s, i) => (
              <button
                key={s.pin.id}
                aria-pressed={s === active}
                className={"flag-" + s.status}
                onClick={() => update({ ...filters, selected: s.pin.id })}
              >
                <span className="plantNumber">{i + 1}</span>
                <strong>{s.tag}</strong>
                <span>{s.pin.asset ? s.pin.label : s.pin.body}</span>
                <span>{s.concerns[0] ?? s.work[0]?.title ?? s.pin.asset?.zone}</span>
                <span className="plantStatus">{statusNames[s.status]}</span>
              </button>
            ))}
          </div>
        </>
      )}
    </>
  )
}
