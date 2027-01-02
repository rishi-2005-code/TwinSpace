import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import type { CampusVisit } from "../viewer/links"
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
import { Icon, Spin } from "../ui"
import { niceError, saveFile, titleFile, type Studio, type Twin } from "../types"
import { start, floorPlan } from "./plan"
import { roomPhoto } from "./images"
import { suggestedRooms, type Room } from "./rooms"
import { session, type Session } from "./session"
import type { Navigation, Settings, Realm, Location } from "./scene"
import { campusFor, type Stop } from "../campuses"
import { nearby } from "./campus"
import { CampusMap, CampusDirectory } from "./CampusMap"
import { FloorMap } from "./FloorMap"
import { Destinations, Viewpoints } from "./Destinations"
import { ControlsGuide, Preferences } from "./Preferences"
import { PhotoView } from "./PhotoView"
import { RoomEditor } from "./RoomEditor"
import "./walk.css"

type Props = {
  visit?: CampusVisit
  twin: Twin
  save: (s: Studio) => Promise<void>
  close: () => void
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

export default function Walk({ visit, twin, save, close, source }: Props) {
  const campus = campusFor(twin)
  const [rooms, setRooms] = useState(() =>
    twin.studio.rooms?.length ? twin.studio.rooms : suggestedRooms(twin),
  )
  const plan = useMemo(() => floorPlan(rooms), [rooms])
  const startInside = !!visit?.inside && rooms.some((r) => r.id === visit.stop.key)
  const [here, setHere] = useState(origin)
  const [settings, setSettings] = useState<Settings>(() => ({
    realm: campus && !startInside ? "scan" : "rooms",
    uniform: twin.category === "Industrial" ? "field" : "studio",
    camera: "third",
    free: false,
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
  const pending = useRef<Location | null>(null)
  const indoor = settings.realm === "rooms",
    first = settings.camera === "first",
    writable = twin.role !== "viewer"
  const room = indoor ? rooms.find((r) => r.id === here.id) : undefined
  const portal =
    campus && !indoor && !settings.free && !here.guided && !loading ? nearby(twin, here) : null
  const entrance = portal ? rooms.find((r) => r.id === portal.key) : null
  const destinations = indoor ? "Floor plan" : campus ? "Campus map" : "Viewpoints"
  const panelTitle = drawer === "views" && campus ? "Campus map" : drawer ? panels[drawer] : ""
  const loc = indoor ? (room?.name ?? (here.z >= 0 ? "Entrance lobby" : "Main corridor")) : twin.name
  const paused = !!(drawer || photo || editing)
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
      pose = "pose" in where
    try {
      active.current?.world.jump(where)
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
  function walk(id: string | null) {
    realm("rooms")
    if (!active.current?.world.route(id)) tip("No clear route from here. Try jumping to the room.")
    setWelcome(false)
  }
  function walkSite(stop: Stop) {
    setDrawer(null)
    patch({ free: false, realm: "scan" })
    if (!active.current?.world.walkCampus(stop))
      tip("No clear route here. Choose Jump on the campus map.")
  }
  function enterSite(stop: Stop) {
    if (!rooms.some((r) => r.id === stop.key)) return
    // Preserve the current exterior position at the door. A map shortcut
    // starts there too, so the next exit returns to the correct building.
    if (portal?.key !== stop.key) active.current?.world.jump({ stop, approach: true })
    patch({ free: false })
    jump({ room: stop.key })
  }
  function openPhoto(r: Room) {
    if (!roomPhoto(twin, r)) return
    showPhoto(r)
  }
  function reset() {
    jump(indoor ? { room: null } : { outside: true })
  }
  async function capture() {
    if (!active.current) return
    try {
      const blob = await active.current.capture()
      saveFile(
        blob,
        titleFile(twin) +
          (indoor ? "-illustrative-room" : campus ? "-estimated-campus" : "-scan-walk") +
          ".png",
      )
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
      } else if (visit && campus) {
        runtime.world.jump({ stop: visit.stop, approach: visit.inside })
        if (startInside) runtime.world.jump({ room: visit.stop.key })
        else if (visit.inside) tip("This sample room was removed on this device. Showing its entrance.")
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
    if (photo || editing) return
    if (drawer) closer.current?.focus({ preventScroll: true })
    else canvas.current?.focus({ preventScroll: true })
  }, [drawer, photo, editing, loading])
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (editing || photo || failed || loading || e.altKey || e.metaKey || e.ctrlKey || e.repeat) return
      const code = e.key.toLowerCase()
      if (code === "m") setDrawer(drawer ? null : indoor ? "plan" : "views")
      else if (drawer) return
      else if (code === "f" && entrance && portal) enterSite(portal)
      else if (code === "f" && indoor && campus) realm("scan")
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
    if (editing) return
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
                {campus
                  ? indoor
                    ? "Estimated interior"
                    : "Estimated campus"
                  : indoor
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
              {campus ? "Campus" : "Walk scan"}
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
        {!indoor && campus && (
          <button
            className="tourMini tourBar"
            onClick={() => setDrawer("views")}
            title="Campus map (M)"
            aria-label="Expand campus map"
          >
            <CampusMap campus={campus} twin={twin} here={here} />
            <span>
              <MapIcon />
              Campus map<kbd>M</kbd>
            </span>
          </button>
        )}
        {!indoor && !campus && (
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
          {campus && !indoor && !here.guided && !loading && (
            <div className="tourRoomActions tourBar campusQuick">
              {portal && entrance ? (
                <button className="sitePortal" onClick={() => enterSite(portal)} aria-keyshortcuts="F">
                  <DoorOpen />
                  Enter {entrance.name}
                  <kbd>F</kbd>
                </button>
              ) : settings.free ? (
                <button onClick={() => jump({ outside: true })}>Return to ground</button>
              ) : (
                <button onClick={() => setDrawer("views")}>
                  <MapPinned />
                  Explore {campus.stops.length} stops<kbd>M</kbd>
                </button>
              )}
            </div>
          )}
          {room && !here.guided && (
            <div className="tourRoomActions tourBar">
              {campus && (
                <button onClick={() => realm("scan")} title="Return to campus (F)" aria-keyshortcuts="F">
                  <LogOut />
                  Outside
                </button>
              )}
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
              aria-label={destinations}
            >
              {indoor ? <MapIcon /> : <MapPinned />}
              <span>{destinations}</span>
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
          <aside className="tourPanel" aria-label={panelTitle}>
            <header>
              <Footprints />
              <h2>{panelTitle}</h2>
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
              {drawer === "views" && campus && (
                <CampusDirectory
                  twin={twin}
                  campus={campus}
                  here={here}
                  rooms={rooms}
                  free={settings.free}
                  toggle={() => patch({ free: !settings.free })}
                  walk={walkSite}
                  enter={enterSite}
                  visit={(stop) => jump({ stop })}
                />
              )}
              {drawer === "views" && !campus && (
                <Viewpoints
                  twin={twin}
                  free={settings.free}
                  toggle={() => patch({ free: !settings.free })}
                  outside={() => jump({ outside: true })}
                  camera={(pose) => jump({ pose })}
                  inside={() => jump({ room: null })}
                />
              )}
              {drawer === "character" && <Preferences current={settings} patch={patch} />}
              {drawer === "help" && <ControlsGuide software={software} campus={!!campus} />}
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
