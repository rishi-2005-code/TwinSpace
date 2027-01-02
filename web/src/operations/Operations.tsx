import { Signal } from "./Signal"
import type { Group } from "three"
import { SiteOverview, wholeSite, type PlantFilter } from "./SiteOverview"
import { ReadingImport } from "./ReadingImport"
import { useState } from "react"
import {
  Activity,
  Camera,
  CalendarClock,
  Check,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  Clock3,
  Crosshair,
  Download,
  FileChartColumn,
  FileText,
  LayoutDashboard,
  MapPinPlus,
  Package,
  Pencil,
  Plus,
  Radio,
  Search,
  Sheet,
  TriangleAlert,
  Upload,
  Users,
  Wrench,
} from "lucide-react"
import { api } from "../api"
import { onDevice } from "../browser/urls"
import {
  niceError,
  titleFile,
  systems,
  type Pin,
  type Pose,
  type Sensors,
  type Studio,
  type Twin,
} from "../types"
import { Icon, Modal, Spin } from "../ui"
import {
  inspectOrder,
  summary,
  isLate,
  dayLabel,
  condition,
  orderStates,
  outcomes,
  nextDue,
} from "./records"
import { downloadCAD, downloadCSV, downloadReport, type TableId, tables } from "./reports"
import { schedule, saveCalendar } from "./calendar"
import { RegisterImport } from "./RegisterImport"
import { ScaleCheck } from "./ScaleCheck"
import { CapturePanel } from "./CapturePanel"
import { OrderEditor, type WorkDraft } from "./OrderEditor"
import { SensorTrend } from "./SensorTrend"
import { TeamPanel } from "./TeamPanel"

import type { Target } from "./portfolio"

import type { RegisterPlan } from "./register"
interface Props {
  source: Group | null
  inspect: (ids: string[], first: string, filters: PlantFilter) => void
  resume: RegisterPlan | null
  locateImport: (plan: RegisterPlan | null) => void
  initial?: Target
  twin: Twin
  sensors: Sensors
  refresh: () => Promise<void>
  sensorIssue: boolean
  save: (studio: Studio) => Promise<void>
  notify: (msg: string) => void
  close: () => void
  add: (sensor?: boolean) => void
  edit: (pin: Pin) => void
  focus: (pin: Pin) => void
  camera: (p: Pose) => void
  rebuild: () => void
  calibrate: () => void
}
type View = "overview" | "assets" | "work" | "sensors" | "quality" | "reports" | "team"
const pages = [
  ["overview", "Overview", LayoutDashboard],
  ["assets", "Assets", Package],
  ["work", "Work orders", ClipboardList],
  ["sensors", "Sensors", Radio],
  ["quality", "Scan quality", Camera],
  ["reports", "Reports", FileChartColumn],
  ["team", "Team & activity", Users],
] as const
const includes = (query: string, ...words: (string | undefined)[]) =>
  words.join(" ").toLowerCase().includes(query.toLowerCase().trim())
const priority = (p: string) => <span className={"priority level-" + p}>{p}</span>
const tag = (p: Pin) => p.asset?.tag ?? "Sensor"
function Empty({
  title,
  body,
  button,
  run,
}: {
  title: string
  body: string
  button?: string
  run?: () => void
}) {
  return (
    <div className="opsEmpty">
      <ClipboardCheck />
      <b>{title}</b>
      <p>{body}</p>
      {button && run && (
        <button className="secondary" onClick={run}>
          {button}
        </button>
      )}
    </div>
  )
}

export function Operations(props: Props) {
  const { twin, sensors, close, notify, add, edit, focus } = props
  const [view, setView] = useState<View>(
    props.initial?.view ??
      (twin.studio.marks.some((m) => m.kind === "pin" && (m.asset || m.state !== "info"))
        ? "overview"
        : "assets"),
  )
  const [plant, setPlant] = useState(props.initial?.plant ?? wholeSite)
  const [query, setQuery] = useState(props.initial?.query ?? "")
  const [filter, setFilter] = useState(props.initial?.filter ?? "")
  const [trend, setTrend] = useState<Pin | null>(null)
  const [draft, setDraft] = useState<WorkDraft | null>(() =>
    props.initial?.orderId
      ? (summary(twin, sensors).orders.find(({ order }) => order.id === props.initial?.orderId) ?? null)
      : null,
  )
  const [loadingReadings, setLoadingReadings] = useState(false)
  const [importing, setImporting] = useState(!!props.resume)
  const [busy, setBusy] = useState(false)
  const readOnly = twin.role === "viewer"
  const { assets, orders, devices, open, overdue, alerts } = summary(twin, sensors)
  const { marks } = twin.studio
  function show(key: View, next = "") {
    setDraft(null)
    setView(key)
    setQuery("")
    setFilter(next)
  }
  const rows = assets.filter(
    (p) =>
      (!filter || p.asset.system === filter) &&
      includes(query, p.label, p.asset.tag, p.asset.zone, p.asset.system, p.asset.owner, p.body),
  )
  const tickets = orders.filter(
    ({ pin: p, order: o }) =>
      (!filter ||
        (filter === "overdue" && isLate(o)) ||
        (filter === "pending" && o.status !== "closed") ||
        (filter === "inspections" && !!o.checks?.length) ||
        (filter === "findings" && inspectOrder(o).failed.length > 0) ||
        (filter === "attention" && o.result === "attention") ||
        filter === o.status) &&
      includes(
        query,
        p.asset.tag,
        p.label,
        p.asset.zone,
        o.assignee,
        o.title,
        o.resolution,
        ...(o.checks ?? []).flatMap((c) => [c.label, c.note]),
      ),
  )
  const signals = devices.filter(
    (p) =>
      (!filter || alerts.includes(p)) && includes(query, p.asset?.tag, p.label, p.asset?.zone, p.unit),
  )
  const count = tables(twin, sensors)
  const search = (hint: string) => (
    <label className="opsSearch">
      <Search />
      <input
        aria-label="Search records"
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={hint}
      />
    </label>
  )
  const noMatch = (
    <Empty
      title="No matching records"
      body="Change your search or filter to see more."
      button="Clear filters"
      run={() => show(view)}
    />
  )
  const link = (id: TableId, label: string) => (
    <button
      className="secondary"
      disabled={busy || !count[id].rows.length}
      onClick={() => void csvFrom(id)}
    >
      <Download />
      {label}
    </button>
  )
  async function csvFrom(id: TableId) {
    try {
      setBusy(true)
      const data = id === "history" && !twin.sample ? await api.sensors(twin.id, true) : sensors
      downloadCSV(twin, data, id)
    } catch (e) {
      notify(niceError(e))
    } finally {
      setBusy(false)
    }
  }
  const stats = [
    {
      name: "Assets",
      icon: Package,
      n: assets.length,
      run: () => show("assets"),
      active: view === "assets",
    },
    {
      name: "Open work",
      icon: Wrench,
      n: open.length,
      run: () => show("work", "pending"),
      active: view === "work" && filter === "pending",
    },
    {
      name: "Overdue",
      icon: Clock3,
      n: overdue.length,
      run: () => show("work", "overdue"),
      active: view === "work" && filter === "overdue",
      warn: true,
    },
    {
      name: "Sensor alerts",
      icon: TriangleAlert,
      n: alerts.length,
      run: () => show("sensors", "alert"),
      active: view === "sensors" && filter === "alert",
      warn: true,
    },
  ]
  return (
    <Modal
      className="opsModal"
      title="Operations"
      description={
        twin.name +
        (twin.sample
          ? " · Sample records"
          : readOnly
            ? " · Viewer access"
            : onDevice
              ? " · On this device"
              : " · " + (twin.role === "editor" ? "Editor" : "Owner"))
      }
      close={close}
      locked={busy}
    >
      {props.sensorIssue && (
        <p role="status" className="errorLine">
          <TriangleAlert />
          Sensor refresh failed. Displayed readings and counts may be out of date. Retrying
          automatically.
        </p>
      )}
      {loadingReadings && !readOnly ? (
        <ReadingImport
          twin={twin}
          busy={busy}
          lock={setBusy}
          back={() => setLoadingReadings(false)}
          done={(message) => {
            setLoadingReadings(false)
            show("sensors")
            notify(message)
            void props.refresh().catch((e) => notify(niceError(e)))
          }}
        />
      ) : importing && !readOnly ? (
        <RegisterImport
          resume={props.resume}
          locate={props.locateImport}
          twin={twin}
          save={props.save}
          done={(message) => {
            props.locateImport(null)
            setImporting(false)
            show("assets")
            notify(message)
          }}
          back={() => {
            props.locateImport(null)
            setImporting(false)
          }}
          busy={busy}
          lock={setBusy}
        />
      ) : trend ? (
        <SensorTrend
          twin={twin}
          pin={trend}
          recent={sensors[trend.id]?.history ?? []}
          back={() => setTrend(null)}
          inspect={() => edit(trend)}
          locate={() => focus(trend)}
          investigate={
            trend.asset && !readOnly
              ? (title) => {
                  if (trend.asset) {
                    setDraft({ pin: { ...trend, asset: trend.asset }, title })
                    setTrend(null)
                  }
                }
              : undefined
          }
        />
      ) : draft ? (
        <OrderEditor
          key={draft.order?.id ?? draft.parent?.id + "-draft"}
          open={setDraft}
          initial={draft}
          assets={assets}
          studio={twin.studio}
          save={props.save}
          readOnly={readOnly}
          busy={busy}
          lock={setBusy}
          back={() => (view === "overview" ? setDraft(null) : show("work"))}
          done={(message) => {
            if (view === "overview") setDraft(null)
            else show("work")
            notify(message)
          }}
        />
      ) : (
        <>
          <div className="opsStats">
            {stats.map(({ name, icon: Symbol, n, run, active, warn }) => (
              <button
                key={name}
                aria-pressed={active}
                className={n && warn ? "attention" : ""}
                onClick={run}
              >
                <Symbol />
                <span>{name}</span>
                <b>{n}</b>
              </button>
            ))}
          </div>
          <nav className="opsTabs" aria-label="Operations sections">
            {pages.map(([key, label, Symbol]) =>
              key === "team" && (twin.sample || onDevice) ? null : (
                <button key={key} aria-pressed={key === view} onClick={() => show(key)}>
                  <Symbol />
                  {label}
                </button>
              ),
            )}
          </nav>
          {view === "overview" && (
            <SiteOverview
              twin={twin}
              source={props.source}
              sensors={sensors}
              issue={props.sensorIssue}
              add={add}
              edit={edit}
              locate={focus}
              trend={setTrend}
              manage={setDraft}
              inspect={(ids, first) => props.inspect(ids, first, plant)}
              filters={plant}
              update={setPlant}
            />
          )}
          {view === "assets" && (
            <>
              <div className="opsBar">
                {search("Search tags, owners or zones")}
                <select
                  aria-label="System filter"
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                >
                  <option value="">All systems</option>
                  {systems.map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
                {!readOnly && (
                  <button className="secondary" onClick={() => setImporting(true)}>
                    <Upload />
                    Import
                  </button>
                )}
                {link("assets", "CSV")}
                {!readOnly && (
                  <button className="primary" onClick={() => add()}>
                    <MapPinPlus />
                    Add asset
                  </button>
                )}
              </div>
              {assets.length === 0 ? (
                <Empty
                  title="Locate your first asset"
                  body="Choose Add asset and pick its position in the model. Assign an equipment tag and a team to schedule inspections."
                />
              ) : !rows.length ? (
                noMatch
              ) : (
                <div className="opsTable assetList">
                  <div className="opsHead">
                    <span>Asset / zone</span>
                    <span>System / team</span>
                    <span>Criticality</span>
                    <span>Next due</span>
                    <span>Actions</span>
                  </div>
                  {rows.map((p) => {
                    const a = p.asset,
                      due = nextDue(p),
                      late = a.orders.some((o) => isLate(o))
                    return (
                      <div className="opsRow" key={p.id}>
                        <button className="recordName" onClick={() => edit(p)}>
                          <b>
                            {a.tag} · {p.label}
                          </b>
                          <small>{a.zone || "No zone"}</small>
                        </button>
                        <div>
                          <b>{a.system}</b>
                          <small>{a.owner || "Unassigned"}</small>
                        </div>
                        <div>{priority(a.criticality)}</div>
                        <button
                          className={"dateLink " + (late ? "alarm" : "")}
                          onClick={() => {
                            show("work")
                            setQuery(a.tag)
                          }}
                        >
                          {due ? dayLabel(due) : "No open work"}
                          <small>{late ? "Overdue" : a.orders.length + " work records"}</small>
                        </button>
                        <div className="rowActions">
                          <Icon label={"Locate " + a.tag} onClick={() => focus(p)}>
                            <Crosshair />
                          </Icon>
                          {!readOnly && (
                            <>
                              <Icon label={"Edit " + a.tag} onClick={() => edit(p)}>
                                <Pencil />
                              </Icon>
                              <Icon
                                label={"Create work order for " + a.tag}
                                onClick={() => setDraft({ pin: p })}
                              >
                                <Plus />
                              </Icon>
                            </>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </>
          )}
          {view === "work" && (
            <>
              <div className="opsBar">
                {search("Search work orders")}
                <select
                  aria-label="Work order status"
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                >
                  <option value="">All statuses</option>
                  <option value="pending">All open work</option>
                  <option value="overdue">Overdue</option>
                  <option value="open">Open</option>
                  <option value="active">In progress</option>
                  <option value="closed">Closed</option>
                  <option value="inspections">With checklist</option>
                  <option value="findings">Failed checks</option>
                  <option value="attention">Follow-up needed</option>
                </select>
                {link("work", "CSV")}
                {!readOnly && (
                  <button
                    className="primary"
                    onClick={() => (assets.length ? setDraft({ pin: assets[0] }) : add())}
                  >
                    <Plus />
                    {assets.length ? "New work order" : "Add asset"}
                  </button>
                )}
              </div>
              {!orders.length ? (
                <Empty
                  title="No scheduled work"
                  body={
                    assets.length
                      ? "Add a work order to plan an inspection or a repair."
                      : "Register an asset first to give every work order a location."
                  }
                />
              ) : !tickets.length ? (
                noMatch
              ) : (
                <div className="opsTable taskList">
                  <div className="opsHead">
                    <span>Work / asset</span>
                    <span>Assignee</span>
                    <span>Priority</span>
                    <span>Due date</span>
                    <span>Status</span>
                  </div>
                  {tickets.map(({ order: o, pin: p }) => (
                    <button className="opsRow" key={o.id} onClick={() => setDraft({ pin: p, order: o })}>
                      <span>
                        <b>{o.title}</b>
                        <small>
                          {p.asset.tag} · {p.label}
                        </small>
                        {!!o.checks?.length && (
                          <small>
                            {inspectOrder(o).answered}/{o.checks.length} checks
                            {inspectOrder(o).failed.length
                              ? " · " + inspectOrder(o).failed.length + " failed"
                              : ""}
                          </small>
                        )}
                      </span>
                      <span>{o.assignee || "Unassigned"}</span>
                      <span>{priority(o.priority)}</span>
                      <span className={isLate(o) ? "alarm" : ""}>
                        {dayLabel(o.due)}
                        {isLate(o) && <small>Overdue</small>}
                      </span>
                      <span className={"orderState " + o.status}>
                        {o.status === "closed" && <Check />}
                        {o.result ? outcomes[o.result] : orderStates[o.status]}
                        <ChevronRight />
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
          {view === "sensors" && (
            <>
              <div className="opsBar">
                {search("Search sensors")}
                <select
                  aria-label="Sensor status"
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                >
                  <option value="">All sensors</option>
                  <option value="alert">Alerts only</option>
                </select>
                {!readOnly && !!devices.length && (
                  <button className="secondary" onClick={() => setLoadingReadings(true)}>
                    <Upload />
                    Import readings
                  </button>
                )}
                {link("history", "Readings CSV")}
              </div>
              {!devices.length ? (
                <Empty
                  title="No sensors on this twin"
                  body={
                    twin.sample
                      ? "Use a project built from your photos to track readings."
                      : onDevice
                        ? "Choose Sensor as a pin type to enter readings and track limits in this browser."
                        : "Choose Sensor as a pin type. Record readings or issue a write key to a device."
                  }
                  button={twin.sample ? "Try a practice build" : "Add sensor pin"}
                  run={twin.sample ? props.rebuild : readOnly ? undefined : () => add(true)}
                />
              ) : !signals.length ? (
                noMatch
              ) : (
                <div className="opsTable signalList">
                  <div className="opsHead">
                    <span>Sensor</span>
                    <span>Last reading</span>
                    <span>Limits</span>
                    <span>Trend / status</span>
                    <span>Actions</span>
                  </div>
                  {signals.map((p) => {
                    const { last } = condition(p, sensors)
                    return (
                      <div className="opsRow" key={p.id}>
                        <button className="recordName" onClick={() => edit(p)}>
                          <b>{p.label}</b>
                          <small>
                            {tag(p)} ·{" "}
                            {twin.sample
                              ? "Illustrative"
                              : sensors[p.id]?.connected
                                ? "Device key"
                                : "Manual"}
                          </small>
                        </button>
                        <div>
                          <b>{last ? last.value + " " + p.unit : "—"}</b>
                          <small>{last ? new Date(last.time).toLocaleString() : "Awaiting data"}</small>
                        </div>
                        <div>
                          {p.low ?? "—"} to {p.high ?? "—"} {p.unit}
                          <small>
                            {p.staleMinutes
                              ? "Stale after " + p.staleMinutes + " min"
                              : "No freshness limit"}
                          </small>
                        </div>
                        <button aria-label={"Review trend for " + p.label} onClick={() => setTrend(p)}>
                          <Signal pin={p} sensors={sensors} />
                        </button>
                        <div className="rowActions">
                          <Icon label={"Locate " + p.label} onClick={() => focus(p)}>
                            <Crosshair />
                          </Icon>
                          <Icon label={"Readings for " + p.label} onClick={() => setTrend(p)}>
                            <Activity />
                          </Icon>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </>
          )}
          {view === "quality" && (
            <>
              <CapturePanel
                twin={twin}
                camera={props.camera}
                rebuild={props.rebuild}
                calibrate={props.calibrate}
              />
              <ScaleCheck
                studio={twin.studio}
                save={props.save}
                editable={!readOnly}
                busy={busy}
                lock={setBusy}
              />
            </>
          )}
          {view === "team" && !onDevice && !twin.sample && <TeamPanel twin={twin} />}
          {view === "reports" && (
            <>
              <div className="reportOptions">
                <button className="optionLine" onClick={() => downloadReport(twin, sensors)}>
                  <FileText />
                  <span>
                    <b>Inspection report</b>
                    <small>Open the HTML report in a browser to print or save as PDF.</small>
                  </span>
                  <Download />
                </button>
                <button
                  className="optionLine"
                  disabled={!marks.length}
                  onClick={() => downloadCAD(twin)}
                >
                  <Sheet />
                  <span>
                    <b>CAD annotations · DXF</b>
                    <small>
                      Pins, distances and area outlines. Local Z-up coordinates in{" "}
                      {twin.studio.scale === null ? "relative units" : "metres"}.
                    </small>
                  </span>
                  <Download />
                </button>
                <button
                  className="optionLine"
                  disabled={!open.length}
                  onClick={() => saveCalendar(schedule([twin]), titleFile(twin))}
                >
                  <CalendarClock />
                  <span>
                    <b>Maintenance calendar · ICS</b>
                    <small>
                      {open.length} open due dates. Import as all-day events in your calendar.
                    </small>
                  </span>
                  <Download />
                </button>
                {(Object.keys(count) as TableId[]).map((id) => (
                  <button
                    key={id}
                    className="optionLine"
                    disabled={busy || !count[id].rows.length}
                    onClick={() => void csvFrom(id)}
                  >
                    <Sheet />
                    <span>
                      <b>{count[id].heading} · CSV</b>
                      <small>
                        {id === "history"
                          ? "All retained readings in UTC"
                          : count[id].rows.length + " rows"}
                      </small>
                    </span>
                    {busy ? <Spin /> : <Download />}
                  </button>
                ))}
              </div>
              <p className="helper">
                Reports include all records on this twin, even when a table is filtered. Review site
                details, names and notes before sharing.
              </p>
            </>
          )}
        </>
      )}
    </Modal>
  )
}
