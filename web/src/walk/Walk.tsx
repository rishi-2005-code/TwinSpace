import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import type { Group } from "three"
import {
  ArrowDown,
  ArrowUp,
  Box,
  Camera,
  CircleHelp,
  DoorOpen,
  Eye,
  Footprints,
  House,
  Image as Photo,
  LogOut,
  Map as MapIcon,
  MapPinned,
  Pencil,
  PersonStanding,
  RotateCcw,
  Scan,
  SlidersHorizontal,
  Square,
  X,
} from "lucide-react"
import { Modal } from "../ui"
import { Inspection } from "./Inspection"
import { itinerary, siteStations, type Round } from "../operations/site"
import { OrderEditor, type WorkDraft } from "../operations/OrderEditor"
import { assetsOf } from "../operations/records"
import type { Sensors } from "../types"
import { Icon, Spin } from "../ui"
import { niceError, saveFile, titleFile, type Studio, type Twin } from "../types"
import { start, floorPlan } from "./plan"
import { roomPhoto } from "./images"
import { suggestedRooms, type Room } from "./rooms"
import { session, type Session } from "./session"
import type { Navigation, Settings, Realm, Location } from "./scene"
import { FloorMap } from "./FloorMap"
import { Destinations, Viewpoints } from "./Destinations"
import { ControlsGuide, Preferences } from "./Preferences"
import { PhotoView } from "./PhotoView"
import { RoomEditor } from "./RoomEditor"
import "./walk.css"

type Props = {
  twin: Twin
  save: (s: Studio) => Promise<void>
  close: (selected?: string) => void
  sensors: Sensors
  sensorIssue: boolean
  round: Round | null
  source: () => Group | null
}
const panels = {
  plan: "Floor plan",
  views: "Scan viewpoints",
  character: "Character & camera",
  help: "Walk controls",
}
type Drawer = keyof typeof panels
const origin: Navigation = { ...start, y: 0, id: null, eye: false, guided: false, blocked: false }

export default function Walk({
  twin,
  save,
  close: exit,
  source,
  sensors,
  sensorIssue,
  round: initialRound,
}: Props) {
  const [round, setRound] = useState(initialRound)
  const [current, setCurrent] = useState(initialRound?.first)
  const [draft, setDraft] = useState<WorkDraft | null>(null)
  const [busy, setBusy] = useState(false)
  const [time, setTime] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setTime(Date.now()), 30000)
    return () => clearInterval(id)
  }, [])
  const all = useMemo(
    () => siteStations(twin, sensors, sensorIssue, Math.max(time, Date.now())),
    [time, twin, sensors, sensorIssue],
  )
  const stops = useMemo(() => (round ? itinerary(all, round) : []), [all, round])
  const index = Math.max(
    0,
    stops.findIndex((s) => s.pin.id === current),
  )
  const stop = stops[index]
  const close = () => exit(current)
  const [rooms, setRooms] = useState(() =>
    twin.studio.rooms?.length ? twin.studio.rooms : suggestedRooms(twin),
  )
  const plan = useMemo(() => floorPlan(rooms), [rooms])
  const [here, setHere] = useState(origin)
  const [settings, setSettings] = useState<Settings>(() => ({
    realm: initialRound ? "scan" : "rooms",
    uniform: twin.category === "Industrial" ? "field" : "studio",
    camera: initialRound ? "first" : "third",
    free: !!initialRound,
    jog: false,
    steady: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  }))
  const [drawer, setDrawer] = useState<Drawer | null>(null)
  const [photo, showPhoto] = useState<Room | null>(null),
    [editing, edit] = useState<Room | null>(null)
  const [hint, setHint] = useState(""),
    [failed, setFailed] = useState("")
  const [loading, setLoading] = useState(true),
    [software, setSoftware] = useState(false)
  const [welcome, setWelcome] = useState(!twin.sample && !twin.studio.rooms?.length)
  const dialog = useRef<HTMLDialogElement>(null),
    canvas = useRef<HTMLCanvasElement>(null),
    stick = useRef<HTMLDivElement>(null)
  const closer = useRef<HTMLButtonElement>(null)
  const active = useRef<Session | null>(null),
    timer = useRef(0)
  const pending = useRef<Location | null>(stop ? { pin: stop.pin.a } : null)
  const indoor = settings.realm === "rooms",
    first = settings.camera === "first",
    writable = twin.role !== "viewer"
  const room = indoor ? rooms.find((r) => r.id === here.id) : undefined
  const loc = indoor ? (room?.name ?? (here.z >= 0 ? "Entrance lobby" : "Main corridor")) : twin.name
  const paused = !!(drawer || photo || editing || draft)
  function tip(s: string) {
    window.clearTimeout(timer.current)
    setHint(s)
    timer.current = window.setTimeout(() => setHint(""), 3500)
  }
  function patch(change: Partial<Settings>) {
    setSettings((s) => ({ ...s, ...change }))
  }
  function flipCamera() {
    setSettings((s) => ({ ...s, camera: s.camera === "third" ? "first" : "third" }))
  }
  function realm(where: Realm) {
    setDrawer(null)
    patch({ realm: where })
  }
  function jump(where: Location) {
    const inPlan = "room" in where,
      pose = "pose" in where || "pin" in where
    try {
      active.current?.world.jump(where)
      if (!inPlan && !("pin" in where)) setRound(null)
      patch({
        realm: inPlan ? "rooms" : "scan",
        ...(pose ? { camera: "first", free: true } : inPlan ? {} : { free: false }),
      })
      setDrawer(null)
      setWelcome(false)
    } catch (e) {
      tip(niceError(e))
    }
  }
  function visit(id: string, start = false) {
    const target = all.find((s) => s.pin.id === id)
    if (!target) return
    if (start || !round) setRound({ ids: all.map((s) => s.pin.id), first: id })
    setCurrent(id)
    jump({ pin: target.pin.a })
  }
  function walk(id: string | null) {
    realm("rooms")
    if (!active.current?.world.route(id)) tip("No clear route from here. Try jumping to the room.")
    setWelcome(false)
  }
  function openPhoto(r: Room) {
    if (!roomPhoto(twin, r)) return
    showPhoto(r)
  }
  function reset() {
    jump(indoor ? { room: null } : stop ? { pin: stop.pin.a } : { outside: true })
  }
  async function capture() {
    if (!active.current) return
    try {
      const blob = await active.current.capture()
      saveFile(blob, titleFile(twin) + (indoor ? "-illustrative-room" : "-scan-walk") + ".png")
      tip("Saved the current view")
    } catch (e) {
      tip(niceError(e))
    }
  }
  async function saveRooms(next: Room[], target: string | null) {
    await save({ ...twin.studio, rooms: next })
    pending.current = { room: target }
    setRooms(next)
    setLoading(true)
    setDrawer(null)
    setWelcome(false)
    edit(null)
    patch({ realm: "rooms" })
    tip(target ? "Room saved" : "Room removed")
  }
  useLayoutEffect(() => {
    const el = dialog.current!
    el.showModal()
    return () => {
      window.clearTimeout(timer.current)
      el.close()
    }
  }, [])
  useEffect(() => {
    try {
      const runtime = session({
        canvas: canvas.current!,
        stick: stick.current!,
        twin,
        plan,
        source,
        initial: settings,
        flipCamera,
        tip,
        ready: (cpu) => {
          setSoftware(cpu)
          setLoading(false)
        },
        failure: (e) => {
          setFailed(niceError(e))
          setLoading(false)
        },
        report: (nav) => {
          setHere(nav)
          if (nav.blocked) tip("Route blocked. Move to a clear spot and try again.")
        },
      })
      active.current = runtime
      if (pending.current) {
        runtime.world.jump(pending.current)
        pending.current = null
      }
      return () => {
        runtime.dispose()
        active.current = null
      }
    } catch (e) {
      setFailed(niceError(e))
      setLoading(false)
    }
  }, [plan])
  useLayoutEffect(() => {
    active.current?.set(settings, paused)
  }, [settings, paused])
  useEffect(() => {
    if (photo || editing || draft) return
    if (drawer) closer.current?.focus({ preventScroll: true })
    else canvas.current?.focus({ preventScroll: true })
  }, [drawer, photo, editing, loading, draft])
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        draft ||
        editing ||
        photo ||
        failed ||
        loading ||
        e.altKey ||
        e.metaKey ||
        e.ctrlKey ||
        e.repeat
      )
        return
      const code = e.key.toLowerCase()
      if (code === "m") setDrawer(drawer ? null : indoor ? "plan" : "views")
      else if (drawer) return
      else if (code === "p" && room) openPhoto(room)
      else if (code === "r") reset()
      else if (code === "?") setDrawer("help")
      else return
      e.preventDefault()
    }
    window.addEventListener("keydown", key)
    return () => window.removeEventListener("keydown", key)
  })
  function escape() {
    if (editing || draft) return
    if (photo) showPhoto(null)
    else if (drawer) setDrawer(null)
    else close()
  }
  return (
    <dialog
      ref={dialog}
      className="walkTour"
      aria-label={"Walk through " + twin.name}
      onCancel={(e) => {
        if (e.target === e.currentTarget) {
          e.preventDefault()
          escape()
        }
      }}
      onDrop={(e) => {
        e.preventDefault()
        e.stopPropagation()
      }}
      onDragOver={(e) => {
        e.preventDefault()
        e.stopPropagation()
      }}
    >
      <canvas
        ref={canvas}
        tabIndex={0}
        className="tourCanvas"
        aria-label="Walk in 3D with WASD. Drag to look around or press M for destinations."
        inert={paused}
      />
      <div className="tourHud" inert={paused || !!failed}>
        <header className="tourHead">
          <div className="tourLocation tourBar">
            <span className="tourGlyph">{indoor ? <DoorOpen /> : <Box />}</span>
            <div>
              <strong aria-live="polite">{loc}</strong>
              <small>
                {indoor
                  ? "Illustrative layout"
                  : twin.studio.scale === null
                    ? "Estimated scale"
                    : "Project scale"}
              </small>
            </div>
          </div>
          <div className="tourRealms tourBar" role="group" aria-label="Walk environment">
            <button aria-pressed={indoor} onClick={() => realm("rooms")}>
              <House />
              Rooms
            </button>
            <button aria-pressed={!indoor} onClick={() => realm("scan")}>
              <Box />
              Walk scan
            </button>
          </div>
          <button className="tourExit tourBar" onClick={close} aria-label="Exit walk">
            <LogOut />
            <span>Exit walk</span>
          </button>
        </header>
        {indoor && (
          <button
            className="tourMini tourBar"
            onClick={() => setDrawer("plan")}
            title="Open floor plan (M)"
            aria-label="Expand floor plan"
          >
            <FloorMap plan={plan} here={here} />
            <span>
              <MapIcon />
              Floor plan<kbd>M</kbd>
            </span>
          </button>
        )}
        {indoor && welcome && !room && !loading && (
          <div className="tourWelcome tourBar">
            <Icon label="Dismiss introduction" onClick={() => setWelcome(false)}>
              <X />
            </Icon>
            <strong>Explore a starter layout</strong>
            <p>
              Rooms and furnishings are examples. Add your interior photos or choose Walk scan to see the
              captured surfaces.
            </p>
            <button
              onClick={() => {
                setDrawer("plan")
                setWelcome(false)
              }}
            >
              {writable ? "Set up rooms" : "See floor plan"}
              <MapIcon />
            </button>
          </div>
        )}
        {!indoor && stop && (
          <Inspection
            stations={stops}
            index={index}
            sample={!!twin.sample}
            editable={writable}
            go={(i) => visit(stops[i].pin.id)}
            manage={setDraft}
            end={() => (initialRound ? close() : setRound(null))}
          />
        )}
        {!indoor && !stop && (
          <div className="tourScanCard tourBar">
            <strong>
              {twin.sample
                ? "Sample model"
                : twin.result?.mode === "depth"
                  ? "Single-photo depth"
                  : "Reconstructed surfaces"}
            </strong>
            <small>
              {twin.result?.mode === "depth"
                ? "Hidden rooms need interior photos."
                : "Use free movement to pass through surfaces."}
            </small>
            <button aria-pressed={settings.free} onClick={() => patch({ free: !settings.free })}>
              Free move <b>{settings.free ? "On" : "Off"}</b>
            </button>
          </div>
        )}
        {first && <div className="tourReticle" aria-hidden />}
        {here.guided && (
          <button className="tourMoving tourBar" onClick={() => active.current?.world.cancel()}>
            <Square />
            Stop walking
          </button>
        )}
        <div ref={stick} className="tourStick" role="group" aria-label="Drag joystick to walk">
          <span />
          <i />
          <b />
        </div>
        {!indoor && settings.free && (
          <div className="tourLift tourBar">
            {[1, -1].map((sign) => (
              <button
                key={sign}
                aria-label={sign === 1 ? "Rise" : "Descend"}
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId)
                  active.current?.lift(sign)
                }}
                onLostPointerCapture={() => active.current?.lift(0)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") active.current?.lift(sign)
                }}
                onKeyUp={() => active.current?.lift(0)}
                onBlur={() => active.current?.lift(0)}
              >
                {sign === 1 ? <ArrowUp /> : <ArrowDown />}
              </button>
            ))}
          </div>
        )}
        <div className="tourDock">
          {room && !here.guided && (
            <div className="tourRoomActions tourBar">
              {roomPhoto(twin, room) && (
                <button onClick={() => openPhoto(room)}>
                  {room.panorama ? <Scan /> : <Photo />}
                  {room.panorama ? "Look around 360°" : "View room photo"}
                </button>
              )}
              {writable && (
                <button onClick={() => edit(room)}>
                  <Pencil />
                  {roomPhoto(twin, room) ? "Edit" : "Edit room"}
                </button>
              )}
            </div>
          )}
          <div className="tourBar tourActions">
            <button
              onClick={() => setDrawer(indoor ? "plan" : "views")}
              title="Destinations (M)"
              aria-label={indoor ? "Floor plan" : "Viewpoints"}
            >
              {indoor ? <MapIcon /> : <MapPinned />}
              <span>{indoor ? "Floor plan" : "Viewpoints"}</span>
            </button>
            <button
              onClick={flipCamera}
              aria-label={first ? "Switch to follow camera" : "Switch to first person"}
              title="Switch camera (C)"
            >
              {first ? <Eye /> : <PersonStanding />}
              <span>{first ? "First person" : "Follow"}</span>
            </button>
            <i />
            <Icon label="Character and camera" onClick={() => setDrawer("character")}>
              <SlidersHorizontal />
            </Icon>
            <Icon label="Save walk snapshot" onClick={() => void capture()}>
              <Camera />
            </Icon>
            <Icon label="Reset position" onClick={reset}>
              <RotateCcw />
            </Icon>
            <Icon label="Walk controls" onClick={() => setDrawer("help")}>
              <CircleHelp />
            </Icon>
          </div>
          <div className="tourHints">
            <span>
              <kbd>W</kbd>
              <kbd>A</kbd>
              <kbd>S</kbd>
              <kbd>D</kbd> Move
            </span>
            <span>Drag to look</span>
            <span>
              <kbd>Shift</kbd> Jog
            </span>
            <span>
              <kbd>C</kbd> Camera
            </span>
          </div>
          <div className="tourTouchHint">Joystick to move · Drag to look</div>
        </div>
      </div>
      {hint && !photo && !drawer && (
        <div className="tourToast tourBar" role="status">
          {hint}
        </div>
      )}
      {loading && (
        <div className="tourMessage" role="status">
          <Spin />
          Preparing walk
        </div>
      )}
      {failed && (
        <div className="tourMessage" role="alert">
          {failed}
          <button className="primary" onClick={close}>
            Exit walk
          </button>
        </div>
      )}
      {drawer && !photo && (
        <div
          className="tourShade"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDrawer(null)
          }}
        >
          <aside className="tourPanel" aria-label={panels[drawer]}>
            <header>
              <Footprints />
              <h2>{panels[drawer]}</h2>
              <button
                className="iconButton"
                ref={closer}
                aria-label="Return to walk"
                onClick={() => setDrawer(null)}
              >
                <X />
              </button>
            </header>
            <div className="tourContent">
              {drawer === "plan" && (
                <Destinations
                  twin={twin}
                  plan={plan}
                  here={here}
                  walk={walk}
                  jump={(id) => jump({ room: id })}
                  edit={edit}
                  photo={openPhoto}
                />
              )}
              {drawer === "views" && (
                <>
                  {all.length > 0 && (
                    <>
                      <h3>Equipment inspection</h3>
                      <p className="tourNote">
                        Jump to a virtual viewpoint. Free movement is enabled. Only saved work orders
                        update maintenance records.
                      </p>
                      <div className="tourRows">
                        {all.map((s, i) => (
                          <button
                            className="tourRow tourDestination"
                            key={s.pin.id}
                            onClick={() => visit(s.pin.id, true)}
                          >
                            <b>{i + 1}</b>
                            {s.pin.asset ? s.tag + " · " : ""}
                            {s.pin.label}
                            <MapPinned />
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                  <Viewpoints
                    twin={twin}
                    free={settings.free}
                    toggle={() => patch({ free: !settings.free })}
                    outside={() => jump({ outside: true })}
                    camera={(pose) => jump({ pose })}
                    inside={() => jump({ room: null })}
                  />
                </>
              )}
              {drawer === "character" && <Preferences current={settings} patch={patch} />}
              {drawer === "help" && <ControlsGuide software={software} />}
            </div>
          </aside>
        </div>
      )}
      {photo && (
        <PhotoView
          name={photo.name}
          url={roomPhoto(twin, photo)}
          panorama={photo.panorama}
          back={() => showPhoto(null)}
        />
      )}
      {draft && (
        <Modal
          className="opsModal"
          title="Equipment inspection"
          description={
            draft.pin.asset.tag + " · " + draft.pin.label + (twin.sample ? " · Sample records" : "")
          }
          close={() => setDraft(null)}
          locked={busy}
        >
          <OrderEditor
            key={draft.order?.id ?? draft.parent?.id + "-new"}
            returnLabel="Return to inspection"
            open={setDraft}
            initial={draft}
            assets={assetsOf(twin.studio)}
            studio={twin.studio}
            save={save}
            readOnly={!writable}
            busy={busy}
            lock={setBusy}
            back={() => setDraft(null)}
            done={(message) => {
              setDraft(null)
              tip(message)
            }}
          />
        </Modal>
      )}
      {editing && writable && (
        <RoomEditor
          initial={editing}
          list={rooms}
          twin={twin}
          close={() => edit(null)}
          save={saveRooms}
        />
      )}
    </dialog>
  )
}
