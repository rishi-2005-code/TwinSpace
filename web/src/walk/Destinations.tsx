import {
  ArrowUpRight,
  Check,
  DoorOpen,
  Footprints,
  Image as Photo,
  MapPin,
  Pencil,
  Plus,
  Scan,
  ScanLine,
} from "lucide-react"
import { picture, type Twin, type Pose } from "../types"
import { Icon } from "../ui"
import { FloorMap } from "./FloorMap"
import { newRoom, type Room } from "./rooms"
import type { Plan } from "./plan"
import type { Navigation } from "./scene"

type Props = {
  twin: Twin
  plan: Plan
  here: Navigation
  walk: (id: string | null) => void
  jump: (id: string | null) => void
  edit: (room: Room) => void
  photo: (room: Room) => void
}

export function Destinations({ twin, plan, here, walk, jump, edit, photo }: Props) {
  const writable = twin.role !== "viewer",
    count = plan.suites.length
  return (
    <>
      <p className="tourNote">
        This furnished layout is illustrative. Choose a room to walk there, or use the diagonal arrow to
        jump inside.
      </p>
      <div className="tourMapScroll">
        <FloorMap plan={plan} here={here} go={walk} />
      </div>
      <div className="tourSubhead">
        <h3>
          {count} {count === 1 ? "room" : "rooms"}
        </h3>
        {writable && (
          <button disabled={count >= 24} onClick={() => edit(newRoom("Office", ""))}>
            <Plus />
            Add room
          </button>
        )}
      </div>
      <div className="tourRows">
        <div className={"tourRow" + (here.z >= 0 ? " isHere" : "")}>
          <button
            className="tourDestination"
            onClick={() => walk(null)}
            aria-label="Walk to entrance lobby"
          >
            <b>
              <DoorOpen />
            </b>
            <strong>
              Lobby<small>Main entrance</small>
            </strong>
          </button>
          <Icon label="Jump to lobby" onClick={() => jump(null)}>
            <ArrowUpRight />
          </Icon>
        </div>
        {plan.suites.map(({ room: r, index, sign }) => (
          <div key={r.id} className={"tourRow" + (here.id === r.id ? " isHere" : "")}>
            <button
              className="tourDestination"
              onClick={() => walk(r.id)}
              aria-label={"Walk to " + r.name}
            >
              <b>{String(index + 1).padStart(2, "0")}</b>
              <strong>
                {r.name}
                <small>
                  {sign > 0 ? "Left" : "Right"} · {r.width} × {r.depth} m
                </small>
              </strong>
            </button>
            {(r.jpeg || r.source !== null) && (
              <Icon label={"Open interior photo of " + r.name} onClick={() => photo(r)}>
                {r.panorama ? <Scan /> : <Photo />}
              </Icon>
            )}
            {writable && (
              <Icon label={"Edit " + r.name} onClick={() => edit(r)}>
                <Pencil />
              </Icon>
            )}
            <Icon label={"Jump to " + r.name} onClick={() => jump(r.id)}>
              <ArrowUpRight />
            </Icon>
          </div>
        ))}
      </div>
      {count === 24 && <p className="tourNote">This plan has reached the 24-room limit.</p>}
      {writable && (
        <p className="tourNote">
          Edit a room to attach an interior photo or a 360° panorama. Changes are saved with the project.
        </p>
      )}
    </>
  )
}

type SurveyProps = {
  twin: Twin
  free: boolean
  toggle: () => void
  outside: () => void
  camera: (pose: Pose) => void
  inside: () => void
}

export function Viewpoints({ twin, free, toggle, outside, camera, inside }: SurveyProps) {
  const views = twin.result?.cameras ?? []
  return (
    <>
      <p className="tourNote">
        {twin.sample
          ? "Explore the surfaces of the example model."
          : twin.result?.mode === "depth"
            ? "This photo provides visible surfaces and estimated depth. It can’t reveal hidden walls or rooms."
            : "Explore the geometry recovered from your photos. Unseen surfaces may be missing."}
        {twin.studio.scale === null
          ? " Walking scale is approximate. Use Calibrate in the studio to set a known distance."
          : " Walking distances use the project scale."}
      </p>
      <button className="tourToggle" aria-pressed={free} onClick={toggle}>
        <ScanLine />
        <strong>
          Free movement
          <small>Pass through surfaces. Use Q and E or the height buttons to move down and up.</small>
        </strong>
        <span>{free && <Check />}</span>
      </button>
      <div className="tourRows">
        <button className="tourRow tourDestination" onClick={outside}>
          <b>
            <MapPin />
          </b>
          Outside entrance
          <ArrowUpRight />
        </button>
        <button className="tourRow tourDestination" onClick={inside}>
          <b>
            <Footprints />
          </b>
          Illustrative rooms
          <DoorOpen />
        </button>
      </div>
      {views.length > 0 && (
        <>
          <h3>Photo viewpoints</h3>
          <p className="tourNote">
            Jump to a registered camera at eye level. Free movement stays on so you can inspect the scan
            from that position.
          </p>
          <div className="tourCameras">
            {views.map((v, i) => (
              <button key={i} onClick={() => camera(v)}>
                <img alt="" src={picture(twin, v.id)} loading="lazy" />
                <span>Photo {v.id + 1}</span>
              </button>
            ))}
          </div>
        </>
      )}
    </>
  )
}
