import { campusLink } from "../viewer/links"
import { useState } from "react"
import { ArrowUpRight, Check, Link, DoorOpen, Footprints, ScanLine } from "lucide-react"
import { CampusSources } from "../CampusSources"
import type { Campus, Stop } from "../campuses"
import type { Twin } from "../types"
import type { Navigation } from "./scene"
import type { Room } from "./rooms"
import { siteScale } from "./campus"
import geometry from "../samples.json"

type Props = { campus: Campus; twin: Twin; here: Navigation }
type MapProps = Props & { selected?: Stop; select?: (stop: Stop) => void }
const percent = (position: number, span: number) => 100 * (0.5 + position / span) + "%"

export function CampusMap({ campus, twin, here, selected, select }: MapProps) {
  const { scale, bounds } = geometry[campus.id]
  const w = (bounds[1][0] - bounds[0][0]) * scale
  const d = (bounds[1][2] - bounds[0][2]) * scale
  const s = siteScale(twin, campus)
  const x = here.x / s,
    z = here.z / s
  return (
    <div
      className={"campusMap" + (select ? " interactive" : "")}
      style={{ aspectRatio: String(w / d) }}
      role={select ? "group" : "img"}
      aria-label="Illustrative site plan and walking direction"
    >
      <img src={"/samples/" + campus.id + "/plan.webp"} alt="" draggable={false} />
      {campus.stops.map((stop, i) => {
        // Separate the two nearby doors and the shared portico on small screens.
        const [xx, , zz] = stop.target
        const spread = campus.id === "eib-bengaluru" && ["library", "it"].includes(stop.key)
        const position = {
          left: percent(spread ? Math.sign(xx) * 10.5 : xx, w),
          top: percent(spread ? -6 : zz, d),
        }
        return select ? (
          <button
            key={stop.key}
            style={position}
            aria-label={"Locate " + stop.title}
            aria-pressed={selected === stop}
            onClick={() => select(stop)}
            title={stop.title}
          >
            {i + 1}
          </button>
        ) : (
          <i key={stop.key} style={position} />
        )
      })}
      {Math.abs(x) <= w / 2 && Math.abs(z) <= d / 2 && (
        <b
          className="campusAvatar"
          style={{
            left: percent(x, w),
            top: percent(z, d),
            transform: "translate(-50%,-50%) rotate(" + -here.yaw + "rad)",
          }}
        />
      )}
    </div>
  )
}

function StopLinks({ campus, stop, interior }: { campus: Campus; stop: Stop; interior: boolean }) {
  const [copied, setCopied] = useState<string>()
  const [manual, setManual] = useState("")
  async function copy(inside: boolean) {
    const url = campusLink(location.href, campus, stop, inside)
    setCopied(undefined)
    setManual("")
    try {
      await navigator.clipboard.writeText(url)
      setCopied(inside ? "Interior" : "Exterior")
    } catch {
      setManual(url)
    }
  }
  return (
    <div className="campusLinks">
      <div>
        <button onClick={() => void copy(false)}>
          <Link /> Copy exterior link
        </button>
        {interior && (
          <button onClick={() => void copy(true)}>
            <Link /> Copy room link
          </button>
        )}
      </div>
      {manual && (
        <input
          type="text"
          readOnly
          aria-label="Copy campus link"
          value={manual}
          onFocus={(e) => e.currentTarget.select()}
          autoFocus
        />
      )}
      {(manual || copied) && (
        <p role="status">
          {copied ? copied + " link copied." : "Select the address to copy it."} This opens the sample.
          Your edits and photos stay on your device.
        </p>
      )}
    </div>
  )
}

type Directory = Props & {
  rooms: Room[]
  free: boolean
  toggle: () => void
  visit: (s: Stop) => void
  walk: (s: Stop) => void
  enter: (s: Stop) => void
}

export function CampusDirectory({
  campus,
  twin,
  here,
  rooms,
  free,
  toggle,
  walk,
  visit,
  enter,
}: Directory) {
  const scale = siteScale(twin, campus)
  const range = (s: Stop) => {
    const [x, z] = s.room?.door ?? s.from
    return Math.hypot(here.x / scale - x, here.z / scale - z)
  }
  const [stop, select] = useState(() => campus.stops.reduce((a, b) => (range(a) <= range(b) ? a : b)))
  const roomFor = (s: Stop) => rooms.find((r) => r.id === s.key)
  const inside = roomFor(stop)
  return (
    <>
      <p className="tourNote">
        Select a numbered stop. Walk to the door and press F to enter, or open a room directly. Layout
        and interiors are estimated.
      </p>
      <div className="campusGuide">
        <CampusMap campus={campus} twin={twin} here={here} selected={stop} select={select} />
        <div className="campusCard">
          <h3>{stop.title}</h3>
          <p>{stop.detail}</p>
          <div className="campusActions">
            <button onClick={() => walk(stop)}>
              <Footprints />
              Walk there
            </button>
            <button onClick={() => visit(stop)}>
              <ArrowUpRight />
              Jump
            </button>
            {inside && (
              <button onClick={() => enter(stop)} title={inside.name}>
                <DoorOpen />
                Enter
              </button>
            )}
          </div>
          <StopLinks key={stop.key} campus={campus} stop={stop} interior={!!inside && !!stop.room} />
        </div>
      </div>
      <div className="tourSubhead">
        <h3>{campus.stops.length} stops</h3>
        <span>{campus.stops.filter(roomFor).length} interiors</span>
      </div>
      <div className="tourRows">
        {campus.stops.map((s, i) => {
          const room = roomFor(s)
          return (
            <div className={"tourRow siteRow" + (s === stop ? " isHere" : "")} key={s.key}>
              <button
                className="tourDestination"
                aria-label={"Walk to " + s.title}
                title={"Walk to " + s.title}
                onClick={() => walk(s)}
              >
                <b>{i + 1}</b>
                <strong>
                  {s.title}
                  <small>{room ? room.name : "Exterior"} · Walk</small>
                </strong>
              </button>
              <button
                className="iconButton"
                title={"Jump to " + s.title}
                aria-label={"Jump to " + s.title}
                onClick={() => visit(s)}
              >
                <ArrowUpRight />
              </button>
              {room && (
                <button className="siteEnter" aria-label={"Enter " + room.name} onClick={() => enter(s)}>
                  Enter
                </button>
              )}
            </div>
          )
        })}
      </div>
      <button className="tourToggle" aria-pressed={free} onClick={toggle}>
        <ScanLine />
        <strong>
          Free movement
          <small>Pass through walls. Use Q and E or the height buttons to move down and up.</small>
        </strong>
        <span>{free && <Check />}</span>
      </button>
      <CampusSources campus={campus} />
    </>
  )
}
