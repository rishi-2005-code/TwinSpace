import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type Ref,
} from "react"
import {
  Box,
  Camera,
  ChartScatter,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Footprints,
  Focus,
  Hand,
  Images,
  Info,
  Layers,
  MapPinPlus,
  Maximize2,
  Minimize2,
  Minus,
  Orbit,
  Pentagon,
  Undo2,
  Plus,
  Radio,
  RotateCcw,
  Ruler,
  ScanLine,
  TriangleRight,
  X,
} from "lucide-react"
import { exampleSensors } from "../samples"
import { api } from "../api"
import {
  distance,
  niceError,
  saveFile,
  titleFile,
  uuid,
  type Layers as LayerState,
  type Mark,
  type SavedView,
  type Mode,
  type Section,
  type Sensors,
  type Studio,
  type Tool,
  type Twin,
  type Vec,
} from "../types"
import { Icon, Spin } from "../ui"
import { MarkDialog, readingAlarm } from "./Marks"
import { PanelContent, type Panel } from "./Panels"
import { AreaDialog } from "../operations/AreaDialog"
import { polygon, corners, measureText } from "../operations/geometry"
import { newAsset, isLate, isStale } from "../operations/records"
import type { Round } from "../operations/site"
import type { Target } from "../operations/portfolio"
import { temporaryPins, undoPosition, placeNext, type RegisterPlan } from "../operations/register"
import { Operations } from "../operations/Operations"
import { SavedViews } from "./SavedViews"
import { World } from "./World"

const Walk = lazy(() => import("../walk/Walk"))

export interface ViewerHandle {
  operations: (to?: Target) => void
  snapshot: () => Promise<Blob>
}
interface Props {
  linkedView: string
  twin: Twin
  onSave: (s: Studio) => Promise<void>
  rebuild: () => void
  rename: () => void
  notify: (s: string) => void
  help: () => void
  ref: Ref<ViewerHandle>
}

const labels = { model: "3D Model", points: "Point Cloud", wireframe: "Wireframe" }
function ModeIcon({ mode }: { mode: Mode }) {
  if (mode === "model") return <Box />
  if (mode === "wireframe")
    return (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.65"
        strokeLinejoin="round"
      >
        <path d="m12 2 9.2 5.3v9.5L12 22l-9.2-5.2V7.3L12 2Z" />
        <path d="m3 7.3 9 5.2 9-5.2m-18 9.4 9-4.2 9 4.2M12 2v20" />
      </svg>
    )
  return (
    <svg viewBox="0 0 24 24" fill="currentColor">
      {[
        [4, 6],
        [12, 3],
        [20, 6],
        [8, 9],
        [16, 9],
        [4, 12],
        [12, 12],
        [20, 12],
        [8, 15],
        [16, 15],
        [4, 18],
        [12, 21],
        [20, 18],
      ].map(([x, y]) => (
        <circle key={x + "-" + y} cx={x} cy={y} r={1.55} />
      ))}
    </svg>
  )
}

const axes: [Vec, string, string][] = [
  [[1, 0, 0], "X", "#e75b65"],
  [[0, 1, 0], "Y", "#28aa76"],
  [[0, 0, 1], "Z", "#4286e4"],
]
function move(el: HTMLElement, x: number, y: number, show: boolean) {
  el.style.transform = "translate(" + x + "px," + y + "px)"
  el.style.visibility = show ? "visible" : "hidden"
}
function projectOverlay(el: HTMLDivElement, w: World, marks: Mark[], start: Vec | null, outline: Vec[]) {
  const rot = w.camera.matrixWorldInverse.elements
  axes.forEach(([_, axis], i) => {
    const arm = el.querySelector<SVGLineElement>("#arm" + axis)!
    const cap = el.querySelector<SVGGElement>("#cap" + axis)!
    const x = 42 + rot[i * 4] * 31,
      y = 42 - rot[i * 4 + 1] * 31
    arm.setAttribute("x2", String(x))
    arm.setAttribute("y2", String(y))
    cap.setAttribute("transform", "translate(" + x + " " + y + ")")
  })
  function boundary(id: string, points: Vec[]) {
    const shape = el.querySelector<SVGPolygonElement>("#" + id)
    if (!shape) return false
    const coords = points.map((p) => w.project(p))
    const visible = coords.every((p) => p.visible)
    shape.style.visibility = visible ? "visible" : "hidden"
    shape.setAttribute("points", coords.map((p) => p.x + "," + p.y).join(" "))
    return visible
  }
  if (outline.length) boundary("draftArea", outline)
  for (const mark of marks) {
    const node = el.querySelector<HTMLElement>("#mark-" + mark.id)
    if (!node) continue
    const a = w.project(mark.a)
    if (mark.kind === "pin") move(node, a.x, a.y, a.visible)
    else if (mark.kind === "area") {
      const points = corners(mark)
      const visible = boundary("zone-" + mark.id, points)
      const center: Vec = [0, 0, 0]
      for (const p of points) for (let k = 0; k < 3; k++) center[k] += p[k] / points.length
      const pos = w.project(center)
      move(node, pos.x, pos.y, pos.visible && visible)
    } else {
      const b = w.project(mark.b)
      move(node, (a.x + b.x) / 2, (a.y + b.y) / 2, a.visible && b.visible)
      const line = el.querySelector<SVGLineElement>("#line-" + mark.id)
      if (line) {
        line.style.display = a.visible && b.visible ? "" : "none"
        for (const [k, v] of Object.entries({ x1: a.x, y1: a.y, x2: b.x, y2: b.y }))
          line.setAttribute(k, String(v))
      }
    }
  }
  const first = el.querySelector<HTMLElement>(".firstPoint")
  if (first && start) {
    const a = w.project(start)
    move(first, a.x, a.y, a.visible)
  }
}

export default function Viewer({ linkedView, twin, onSave, rebuild, rename, notify, help, ref }: Props) {
  const [mode, setMode] = useState<Mode>("model")
  const [tool, setTool] = useState<Tool>("orbit")
  const [layers, setLayers] = useState<LayerState>({
    grid: true,
    shadows: true,
    pins: true,
    cameras: false,
  })
  const [section, setSection] = useState<Section | null>(null)
  const [panel, setPanel] = useState<Panel | "views" | null>(null)
  const [walking, setWalking] = useState(false)
  const [round, setRound] = useState<(Round & { plant: Target["plant"] }) | null>(null)
  const [ready, setReady] = useState(false)
  const [loading, setLoading] = useState(false)
  const [fallback, setFallback] = useState(false)
  const [error, setError] = useState("")
  const [retry, setRetry] = useState(0)
  const [selected, setSelected] = useState<Mark | null>(null)
  const [start, setStart] = useState<Vec | null>(null)
  const [outline, setOutline] = useState<Vec[]>([])
  const [ops, setOps] = useState<boolean | Target>(false)
  const [placingSensor, setPlacingSensor] = useState(false)
  const [placingAsset, setPlacingAsset] = useState(false)
  const [stopId, setStopId] = useState("")
  const route = twin.studio.views ?? []
  const stopIndex = route.findIndex((v) => v.id === stopId)
  const stop = route[stopIndex]
  const [highlight, setHighlight] = useState("")
  const readOnly = twin.role === "viewer"
  const [expanded, setExpanded] = useState(false)
  const [sensors, setSensors] = useState<Sensors>(() =>
    twin.sample && twin.id === "foundry" ? exampleSensors() : {},
  )
  const scope = useRef<HTMLElement>(null)
  const overlay = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const world = useRef<World | null>(null)
  const overviewSource = useMemo(
    () => (ready && ops ? (world.current?.walkSource() ?? null) : null),
    [ready, retry, twin.id, ops],
  )
  const [register, setRegister] = useState<RegisterPlan | null>(null)
  const placing = register && !ops ? register : null
  const unplaced = placing?.rows.filter((r) => !r.at) ?? []
  const marks = placing ? [...twin.studio.marks, ...temporaryPins(placing)] : twin.studio.marks
  function reviewPositions() {
    setTool("orbit")
    setPanel(null)
    setOps(true)
  }
  const sensorIds = marks
    .filter((m) => m.kind === "pin" && m.state === "sensor")
    .map((m) => m.id)
    .join("/")
  const [sensorIssue, setSensorIssue] = useState(false)
  const sensorRequest = useRef(0)
  const sensorRefresh = useCallback(async () => {
    if (twin.sample) return
    const request = ++sensorRequest.current
    try {
      const values = await api.sensors(twin.id)
      if (request !== sensorRequest.current) return
      setSensors(values)
      setSensorIssue(false)
    } catch {
      if (request !== sensorRequest.current) return
      setSensorIssue(true)
      throw new Error(
        "The change was saved. Readings could not refresh. Check the connection before recording another value.",
      )
    }
  }, [twin.id, twin.sample])
  useEffect(() => {
    if (!sensorIds || twin.sample) {
      setSensorIssue(false)
      return
    }
    let active = true
    const refresh = () => {
      if (active && !document.hidden) void sensorRefresh().catch(() => {})
    }
    refresh()
    document.addEventListener("visibilitychange", refresh)
    window.addEventListener("online", refresh)
    const id = window.setInterval(refresh, 6000)
    return () => {
      active = false
      sensorRequest.current++
      document.removeEventListener("visibilitychange", refresh)
      window.removeEventListener("online", refresh)
      window.clearInterval(id)
    }
  }, [sensorIds, sensorRefresh, twin.sample])

  const activate = (next: Tool, asset = false) => {
    if (placing) return reviewPositions()
    if (readOnly && next !== "pan" && next !== "orbit") {
      notify("This twin is shared with view access.")
      return
    }
    setStopId("")
    setOutline([])
    setPlacingSensor(false)
    setPlacingAsset(asset)
    setHighlight("")
    setPanel(null)
    setTool(next)
    setStart(null)
    if (next !== "orbit" && next !== "pan" && !layers.pins) setLayers({ ...layers, pins: true })
  }
  function togglePanel(next: Panel | "views") {
    if (placing) return reviewPositions()
    setOutline([])
    setPlacingAsset(false)
    setPanel((old) => (old === next ? null : next))
    setTool("orbit")
    setStart(null)
  }
  function restoreView(v: SavedView) {
    if (!ready || !world.current) {
      notify("Wait for the model to load.")
      return
    }
    activate("orbit")
    setStopId(v.id)
    world.current.restore(v.camera)
    setMode(v.mode)
    setLayers(v.layers)
    setSection(v.section)
  }
  function finishArea() {
    const check = polygon(outline)
    if (check.error) {
      notify(check.error)
      return
    }
    setSelected({
      kind: "area",
      id: uuid(),
      label: "Area " + (1 + marks.filter((m) => m.kind === "area").length),
      a: outline[0],
      points: outline.slice(1),
    })
  }
  const pick = (a: Vec | null) => {
    if (readOnly) return
    if (!a) {
      notify("Choose a point on the model.")
      return
    }
    if (placing) {
      if (!unplaced.length) {
        reviewPositions()
        return
      }
      try {
        setRegister(placeNext(placing, a))
      } catch (e) {
        notify(niceError(e))
      }
      return
    }
    if (tool === "area") {
      if (outline.length >= 64) {
        notify("Finish this outline or undo a corner.")
        return
      }
      if (outline.some((p) => distance(p, a) < 0.001)) {
        notify("Choose a different corner or finish the area.")
        return
      }
      setOutline([...outline, a])
      return
    }
    if (tool === "pin") {
      setSelected({
        kind: "pin",
        asset: placingAsset ? newAsset() : undefined,
        id: uuid(),
        label: "",
        body: "",
        state: placingSensor ? "sensor" : "info",
        low: null,
        high: null,
        a,
        unit: "",
      })
    } else if (tool === "measure" || tool === "scale") {
      if (!start) {
        setStart(a)
        return
      }
      if (distance(start, a) < 0.001) {
        notify("Choose a different endpoint.")
        return
      }
      setSelected({
        kind: "distance",
        id: uuid(),
        label: "Distance " + (marks.filter((m) => m.kind === "distance").length + 1),
        a: start,
        b: a,
      })
    }
  }
  const frame = (w: World) => {
    if (overlay.current) projectOverlay(overlay.current, w, marks, outline[0] ?? start, outline)
  }
  const state = useRef({ frame, pick })
  useLayoutEffect(() => {
    state.current = { frame, pick }
    if (world.current && ready) frame(world.current)
  })
  useEffect(() => {
    let scene: World
    setReady(false)
    setError("")
    try {
      scene = new World(canvas.current!, twin, {
        frame: (w) => state.current.frame(w),
        ready: (software) => {
          setFallback(software)
          setReady(true)
        },
        loading: setLoading,
        error: setError,
        pick: (p) => state.current.pick(p),
      })
    } catch (e) {
      console.error(e)
      setError("The viewer could not start. Try reloading this page.")
      return
    }
    world.current = scene
    return () => {
      scene.dispose()
      world.current = null
    }
  }, [twin.id, retry])
  useEffect(() => {
    world.current?.configure(mode, tool, layers, section)
  }, [mode, tool, layers, section, ready, retry])
  useEffect(() => {
    if (!ready || !linkedView) return
    const view = route.find((v) => v.id === linkedView)
    if (view) restoreView(view)
    else notify("This saved view is unavailable. Choose another in Layers.")
  }, [linkedView, ready])
  useImperativeHandle(
    ref,
    () => ({
      operations: (to?: Target) => {
        activate("orbit")
        setOps(to ?? true)
      },
      snapshot: async () => {
        if (!ready || !world.current) throw new Error("Wait for the model to load.")
        return world.current.snapshot()
      },
    }),
    [ready, readOnly, placing],
  )
  async function saveSnapshot() {
    if (!world.current || !ready) return
    try {
      saveFile(await world.current.snapshot(), titleFile(twin) + ".png")
      notify("Snapshot saved")
    } catch (e) {
      notify(niceError(e))
    }
  }
  useEffect(() => {
    function keyboard(e: KeyboardEvent) {
      if (
        document.querySelector("dialog[open]") ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        (e.target as HTMLElement).closest("input,select,textarea,[contenteditable]")
      )
        return
      const w = world.current
      if (!w) return
      switch (e.key.toLowerCase()) {
        case "escape":
          if (panel) setPanel(null)
          else if (tool !== "orbit") activate("orbit")
          else if (stop) setStopId("")
          else if (section) setSection(null)
          else setExpanded(false)
          break
        case "[":
        case "]": {
          if (!stop || panel || activeTool) return
          const next = route[stopIndex + (e.key === "[" ? -1 : 1)]
          if (next) restoreView(next)
          break
        }
        case "w":
          if (ready && !placing && !activeTool) setWalking(true)
          break
        case "v":
          togglePanel("views")
          break
        case "p":
          activate("pin")
          break
        case "a":
          activate("area")
          break
        case "backspace":
          if (tool !== "area") return
          setOutline((old) => old.slice(0, -1))
          break
        case "enter":
          if (tool !== "area" || (e.target as HTMLElement).closest("button")) return
          finishArea()
          break
        case "m":
          activate("measure")
          break
        case "f":
          w.reset()
          break
        case "h":
          activate("pan")
          break
        case "o":
          activate("orbit")
          break
        case "=":
        case "+":
          w.zoom(0.83)
          break
        case "-":
          w.zoom(1.2)
          break
        case "arrowleft":
          w.spin(-0.12, 0)
          break
        case "arrowright":
          w.spin(0.12, 0)
          break
        case "arrowup":
          w.spin(0, -0.1)
          break
        case "arrowdown":
          w.spin(0, 0.1)
          break
        default:
          return
      }
      e.preventDefault()
    }
    window.addEventListener("keydown", keyboard)
    return () => window.removeEventListener("keydown", keyboard)
  })
  const sectionToggle = () => {
    if (placing) return reviewPositions()
    if (section && panel === "section") {
      setSection(null)
      setPanel(null)
      return
    }
    if (!section) setSection({ axis: "y", value: 62 / 100, flipped: false })
    activate("orbit")
    setPanel("section")
  }
  const activeTool = tool === "area" || tool === "measure" || tool === "scale" || tool === "pin"
  const r = twin.result!
  return (
    <main className={"viewer" + (expanded ? " expanded" : "")} ref={scope} aria-label="3D viewer">
      <canvas
        className={"world " + tool}
        ref={canvas}
        tabIndex={0}
        aria-label={
          "Interactive 3D model of " +
          twin.name +
          ". Drag to rotate, scroll to zoom or use the arrow keys."
        }
      />
      <div className="overlay" ref={overlay}>
        {layers.pins && (
          <svg className="measureLines">
            <defs>
              <marker id="endpoint" markerWidth="7" markerHeight="7" refX="3.5" refY="3.5">
                <circle cx="3.5" cy="3.5" r="2.4" fill="white" stroke="#6946ee" />
              </marker>
            </defs>
            {outline.length > 0 && (
              <polygon
                id="draftArea"
                className="areaShape draftShape"
                markerMid="url(#endpoint)"
                markerEnd="url(#endpoint)"
              />
            )}
            {marks.map(
              (m) =>
                m.kind === "area" && (
                  <polygon
                    key={m.id}
                    id={"zone-" + m.id}
                    className="areaShape"
                    markerMid="url(#endpoint)"
                    markerStart="url(#endpoint)"
                  />
                ),
            )}
            {marks.map(
              (m) =>
                m.kind === "distance" && (
                  <line
                    key={m.id}
                    id={"line-" + m.id}
                    markerStart="url(#endpoint)"
                    markerEnd="url(#endpoint)"
                    stroke="#734bff"
                    strokeWidth={2.5}
                  />
                ),
            )}
          </svg>
        )}
        {ready &&
          layers.pins &&
          marks.map((m) => {
            const last = sensors[m.id]?.history.at(-1)
            const alarm =
              m.kind === "pin" &&
              ((last && (readingAlarm(m, last.value) || isStale(m, last))) ||
                m.asset?.orders.some((o) => isLate(o)))
            const label = m.kind === "pin" ? m.label : measureText(m, twin.studio)
            return (
              <div key={m.id} id={"mark-" + m.id} className="anchor">
                <button
                  aria-label={m.kind === "pin" ? m.label : m.label + " · " + label}
                  className={
                    m.kind === "pin"
                      ? "pin " +
                        m.state +
                        (alarm ? " warn" : "") +
                        (highlight === m.id ? " highlighted" : "")
                      : "lengthChip"
                  }
                  onClick={() => {
                    activate("orbit")
                    setSelected(m)
                  }}
                  disabled={activeTool}
                >
                  {m.kind === "pin" ? (
                    <>
                      {m.state === "sensor" && <Radio />}
                      <span className={"pinCaption " + (last ? "reading" : "")}>
                        {m.asset ? m.asset.tag + " · " : ""}
                        {m.label}
                        {last ? " · " + last.value + " " + m.unit : ""}
                      </span>
                    </>
                  ) : (
                    label
                  )}
                </button>
              </div>
            )
          })}
        {(start || outline.length > 0) && <span className="firstPoint" />}
        <svg className="axes" viewBox="0 0 84 84" aria-label="View axes">
          {axes.map(([_, axis, stroke]) => (
            <line
              id={"arm" + axis}
              key={axis}
              x1={42}
              y1={42}
              x2={42}
              y2={42}
              stroke={stroke}
              strokeWidth="2.2"
            />
          ))}
          <circle cx={42} cy={42} r="4.7" fill="#686c80" stroke="white" strokeWidth="1.2" />
          {axes.map(([v, axis, fill]) => (
            <g
              key={axis}
              id={"cap" + axis}
              role="button"
              tabIndex={0}
              aria-label={"View along " + axis + " axis"}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ")
                  world.current?.fit(axis === "Y" ? [0, 1, 0.001] : v)
              }}
              onClick={() => world.current?.fit(axis === "Y" ? [0, 1, 0.001] : v)}
            >
              <circle r="9" fill={fill} />
              <text fill="white" dy=".35em" textAnchor="middle">
                {axis}
              </text>
            </g>
          ))}
        </svg>
      </div>
      <div className="topControls">
        <div className="modeBar surface" role="group" aria-label="Display mode">
          {(["model", "points", "wireframe"] as const).map((key) => (
            <button
              key={key}
              aria-label={labels[key]}
              title={labels[key]}
              aria-pressed={mode === key}
              onClick={() => setMode(key)}
            >
              <ModeIcon mode={key} />
              <span>{labels[key]}</span>
            </button>
          ))}
        </div>
        <div className="topRight">
          <button
            className="walkEntry"
            onClick={() => setWalking(true)}
            disabled={!ready || !!placing}
            title="Walk inside (W)"
            aria-label="Walk inside"
            aria-keyshortcuts="W"
          >
            <Footprints />
            <span>
              Walk<span> inside</span>
            </span>
          </button>
          <button
            className={"surface layerButton " + (panel === "layers" ? "selected" : "")}
            onClick={() => togglePanel("layers")}
            aria-label="Layers"
            title="Layers"
          >
            <Layers />
            <span>Layers</span>
          </button>
          <Icon
            className="surface"
            label="Twin details"
            active={panel === "details"}
            onClick={() => togglePanel("details")}
          >
            <Info />
          </Icon>
          <Icon
            className="surface"
            label={expanded ? "Exit full screen" : "Full screen"}
            onClick={() => setExpanded((v) => !v)}
          >
            {expanded ? <Minimize2 /> : <Maximize2 />}
          </Icon>
        </div>
      </div>
      {panel === "views" && (
        <SavedViews
          twin={twin}
          save={onSave}
          capture={() => {
            if (!ready || !world.current) throw new Error("Wait for the model to load.")
            return { camera: world.current.orbit(), mode, layers, section }
          }}
          go={restoreView}
          close={() => setPanel(null)}
          back={() => setPanel("layers")}
        />
      )}
      {panel && panel !== "views" && (
        <PanelContent
          openViews={() => togglePanel("views")}
          panel={panel}
          setPanel={setPanel}
          twin={twin}
          sensors={sensors}
          layers={layers}
          setLayers={setLayers}
          section={section}
          setSection={setSection}
          edit={setSelected}
          focus={(pos) => {
            world.current?.focus(pos)
            setPanel(null)
            setLayers({ ...layers, pins: true })
          }}
          pose={(c) => world.current?.pose(c)}
          pin={() => activate("pin")}
          calibrate={() => activate("scale")}
          rebuild={() => {
            setPanel(null)
            rebuild()
          }}
          rename={() => {
            setPanel(null)
            rename()
          }}
        />
      )}
      {section && panel !== "section" && (
        <button className="cutStatus surface" onClick={sectionToggle}>
          Section · {section.axis.toUpperCase()} {Math.round(100 * section.value)}%<TriangleRight />
        </button>
      )}
      {!twin.sample && (
        <button
          className="photoStatus surface"
          onClick={() => togglePanel("photos")}
          title="Review source photos"
        >
          <Images />
          {twin.photos.length} {twin.photos.length === 1 ? "photo" : "photos"}
          <span>·</span>
          {r.mode === "depth" ? "Depth preview" : r.registered + " aligned"}
        </button>
      )}
      <div className="zoomControls">
        <Icon label="Fit model (F)" className="surface" onClick={() => world.current?.reset()}>
          <Focus />
        </Icon>
        <div className="surface zoomGroup">
          <Icon label="Zoom in" onClick={() => world.current?.zoom(0.8)}>
            <Plus />
          </Icon>
          <hr />
          <Icon label="Zoom out" onClick={() => world.current?.zoom(1.25)}>
            <Minus />
          </Icon>
        </div>
      </div>
      <div className="toolDock">
        {stop && ready && !activeTool && !panel && (
          <nav aria-label="Inspection route" className="routeNav surface">
            <Icon
              label="Previous view"
              disabled={stopIndex === 0}
              onClick={() => restoreView(route[stopIndex - 1])}
            >
              <ChevronLeft />
            </Icon>
            <button
              className="currentStop"
              title="Return to saved angle"
              aria-live="polite"
              onClick={() => restoreView(stop)}
            >
              <small>
                View {stopIndex + 1} / {route.length}
              </small>
              <b>{stop.name}</b>
            </button>
            <Icon
              label="Next view"
              disabled={stopIndex === route.length - 1}
              onClick={() => restoreView(route[stopIndex + 1])}
            >
              <ChevronRight />
            </Icon>
            <Icon label="End walkthrough" onClick={() => setStopId("")}>
              <X />
            </Icon>
          </nav>
        )}
        {tool === "area" && (
          <div className="toolHint areaHint surface">
            <span>
              {outline.length === 0
                ? "Pick corners around a surface"
                : outline.length + " of 64 corners"}
            </span>
            <Icon
              label="Undo last corner"
              disabled={!outline.length}
              onClick={() => setOutline((old) => old.slice(0, -1))}
            >
              <Undo2 />
            </Icon>
            <button className="textButton" disabled={outline.length < 3} onClick={finishArea}>
              Finish area
            </button>
            <Icon label="Exit tool" onClick={() => activate("orbit")}>
              <X />
            </Icon>
          </div>
        )}
        {placing && (
          <div className="toolHint placeBatch surface">
            <span aria-live="polite">
              {unplaced.length
                ? "Pick " +
                  unplaced[0].draft.asset.tag +
                  " · " +
                  unplaced[0].draft.label +
                  " (" +
                  unplaced.length +
                  " left)"
                : "All positions staged"}
            </span>
            <Icon
              label="Undo position"
              disabled={!placing.rows.some((r) => r.placed)}
              onClick={() => setRegister(undoPosition(placing))}
            >
              <Undo2 />
            </Icon>
            <button className="textButton" onClick={reviewPositions}>
              Review
            </button>
          </div>
        )}
        {activeTool && !placing && tool !== "area" && (
          <div className="toolHint surface">
            <span>
              {tool === "pin"
                ? placingSensor
                  ? "Pick a surface to locate the sensor"
                  : placingAsset
                    ? "Pick a surface to locate the asset"
                    : "Pick a surface to place a pin"
                : (tool === "scale" ? "Set scale · " : "") +
                  (start ? "Pick the second point" : "Pick the first point")}
            </span>
            <Icon label="Exit tool" onClick={() => activate("orbit")}>
              <X />
            </Icon>
          </div>
        )}
        <div className="tools surface" role="group" aria-label="Model tools">
          <Icon active={tool === "orbit"} label="Orbit (O)" onClick={() => activate("orbit")}>
            <Orbit />
          </Icon>
          <Icon
            active={tool === "pan"}
            label="Pan (H)"
            onClick={() => activate(tool === "pan" ? "orbit" : "pan")}
          >
            <Hand />
          </Icon>
          <i />
          <Icon
            disabled={readOnly}
            active={tool === "measure" || tool === "scale"}
            label="Measure (M)"
            onClick={() => activate(tool === "measure" ? "orbit" : "measure")}
          >
            <Ruler />
          </Icon>
          <Icon
            label="Measure area (A)"
            disabled={readOnly}
            active={tool === "area"}
            onClick={() => activate(tool === "area" ? "orbit" : "area")}
          >
            <Pentagon />
          </Icon>
          <Icon
            disabled={readOnly}
            active={tool === "pin"}
            label="Add pin (P)"
            onClick={() => activate(tool === "pin" ? "orbit" : "pin")}
          >
            <MapPinPlus />
          </Icon>
          <Icon active={!!section} label="Section cut" onClick={sectionToggle}>
            <ScanLine />
          </Icon>
          <i />
          <Icon label="Save snapshot" onClick={saveSnapshot} disabled={!ready}>
            <Camera />
          </Icon>
        </div>
        <button className="navigationHint" onClick={help}>
          <span className="desktopOnly">
            {tool === "pan" ? "Drag to pan" : "Drag to orbit"}
            <b>·</b>Scroll to zoom
          </span>
          <span className="mobileOnly">
            Drag to orbit <b>·</b> Pinch to zoom
          </span>
        </button>
      </div>
      {fallback && ready && (
        <span className="fallback">
          <ChartScatter />
          CPU view
        </span>
      )}
      {sensorIssue && ready && !panel && (
        <button className="sensorOffline" onClick={() => void sensorRefresh().catch(() => {})}>
          <Radio /> Readings unavailable · Retry
        </button>
      )}
      {r.note && ready && !panel && !activeTool && !stop && (
        <button className="coverage" onClick={() => setPanel("details")} title={r.note}>
          <CircleHelp />
          {r.mode === "depth"
            ? twin.photos.length > 1
              ? "Photos didn’t align · Using photo 1"
              : "Estimated visible surface"
            : "Partial coverage"}
          <Info />
        </button>
      )}
      {(!ready || loading || error) && (
        <div className={"loadingModel " + (loading && ready ? "mini" : "")}>
          {error ? (
            <>
              <CircleHelp />
              <p>{error}</p>
              <button className="secondary" onClick={() => setRetry((i) => i + 1)}>
                <RotateCcw />
                Retry
              </button>
            </>
          ) : (
            <>
              <Spin />
              <span>{loading ? "Loading points…" : "Opening twin…"}</span>
            </>
          )}
        </div>
      )}
      {ops && (
        <Operations
          source={overviewSource}
          inspect={(ids, first, plant) => {
            setOps(false)
            setRound({ ids, first, plant })
            setWalking(true)
          }}
          refresh={sensorRefresh}
          initial={typeof ops === "object" ? ops : undefined}
          sensorIssue={sensorIssue}
          twin={twin}
          sensors={sensors}
          save={onSave}
          notify={notify}
          resume={register}
          locateImport={(plan) => {
            setRegister(plan)
            if (plan) {
              setOps(false)
              setSection(null)
              activate("pin", true)
            }
          }}
          close={() => {
            setRegister(null)
            setOps(false)
          }}
          add={(sensor = false) => {
            setOps(false)
            activate("pin", !sensor)
            setPlacingSensor(sensor)
          }}
          edit={(pin) => {
            setOps(false)
            setSelected(pin)
          }}
          focus={(pin) => {
            setOps(false)
            setSection(null)
            setHighlight(pin.id)
            setLayers({ ...layers, pins: true })
            world.current?.focus(pin.a)
          }}
          camera={(camera) => {
            setOps(false)
            setSection(null)
            world.current?.pose(camera)
          }}
          rebuild={() => {
            setOps(false)
            rebuild()
          }}
          calibrate={() => {
            setOps(false)
            activate("scale")
          }}
        />
      )}
      {walking && (
        <Suspense
          fallback={
            <div role="status" className="walkStarting">
              <Spin />
              Starting walk
            </div>
          }
        >
          <Walk
            twin={twin}
            source={() => world.current?.walkSource() ?? null}
            round={round}
            sensors={sensors}
            sensorIssue={sensorIssue}
            close={(selected) => {
              setWalking(false)
              if (round)
                setOps({
                  view: "overview",
                  plant: round.plant ? { ...round.plant, selected } : undefined,
                })
              setRound(null)
            }}
            save={onSave}
          />
        </Suspense>
      )}
      {selected?.kind === "area" && (
        <AreaDialog
          area={selected}
          twin={twin}
          save={onSave}
          close={() => {
            setSelected(null)
            activate("orbit")
          }}
        />
      )}
      {selected && selected.kind !== "area" && (
        <MarkDialog
          mark={selected}
          twin={twin}
          sensors={sensors}
          save={onSave}
          calibrate={tool === "scale"}
          refresh={sensorRefresh}
          close={() => {
            setSelected(null)
            activate("orbit")
          }}
        />
      )}
    </main>
  )
}
