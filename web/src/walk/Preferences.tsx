import {
  Check,
  Eye,
  Footprints,
  HardHat,
  PersonStanding,
  Shirt,
  UserRound,
  VideoOff,
  Zap,
} from "lucide-react"
import { uniforms, type Uniform } from "./character"
import type { Settings } from "./scene"

type Props = { current: Settings; patch: (change: Partial<Settings>) => void }

export function Preferences({ current, patch }: Props) {
  return (
    <>
      <h3>Camera</h3>
      <div className="tourPicker">
        <button aria-pressed={current.camera === "third"} onClick={() => patch({ camera: "third" })}>
          <PersonStanding />
          Follow
        </button>
        <button aria-pressed={current.camera === "first"} onClick={() => patch({ camera: "first" })}>
          <Eye />
          First person
        </button>
      </div>
      <p className="tourNote">
        Follow shows your character and moves to eye level in tight spaces. First person looks out from a
        height of 1.62 m.
      </p>
      <h3>Character</h3>
      <div className="tourUniforms">
        {(Object.keys(uniforms) as Uniform[]).map((key) => {
          const Symbol = key === "field" ? HardHat : key === "studio" ? Shirt : UserRound
          return (
            <button
              key={key}
              aria-pressed={current.uniform === key}
              onClick={() => patch({ uniform: key, camera: "third" })}
            >
              <i className={key}>
                <Symbol />
              </i>
              {uniforms[key]}
              {current.uniform === key && <Check />}
            </button>
          )
        })}
      </div>
      <h3>Movement</h3>
      <button
        className="tourToggle"
        aria-pressed={current.jog}
        onClick={() => patch({ jog: !current.jog })}
      >
        <Zap />
        <strong>
          Jog by default<small>Move faster, including on guided routes.</small>
        </strong>
        <span>{current.jog && <Check />}</span>
      </button>
      <button
        className="tourToggle"
        aria-pressed={current.steady}
        onClick={() => patch({ steady: !current.steady })}
      >
        <VideoOff />
        <strong>
          Steady camera<small>Reduce head movement while walking.</small>
        </strong>
        <span>{current.steady && <Check />}</span>
      </button>
    </>
  )
}

export function ControlsGuide({ software, campus }: { software: boolean; campus: boolean }) {
  return (
    <>
      <div className="tourHow">
        <Footprints />
        <p>
          Drag the joystick to move and drag the scene to look around. In Rooms, double-click a clear
          spot on the floor to walk there.
        </p>
      </div>
      <h3>Keyboard controls</h3>
      <dl className="tourKeys">
        {[
          ["Move", "W A S D"],
          ["Look around", "← ↑ ↓ →"],
          ["Jog", "Shift"],
          ["Switch camera", "C"],
          ["Map or viewpoints", "M"],
          ...(campus ? [["Enter room or go outside", "F"]] : []),
          ["Room photo", "P"],
          ["Reset position", "R"],
          ["Free move down / up", "Q E"],
          ["Close", "Esc"],
        ].map(([action, keys]) => (
          <div key={action}>
            <dt>{action}</dt>
            <dd>
              {keys.split(" ").map((k) => (
                <kbd key={k}>{k}</kbd>
              ))}
            </dd>
          </div>
        ))}
      </dl>
      <h3>Exploring the interior</h3>
      <p className="tourNote">
        In Rooms, walk toward a numbered door and it will slide open. The floor plan can guide you to any
        room. Move or drag the view to take over.
      </p>
      <p className="tourNote">
        Add real interior photos in the room editor. Open a room’s 360° photo to look around from the
        spot where it was captured.
      </p>
      <p className="tourNote">
        {campus
          ? "Use the campus map to walk to a landmark, jump to a viewpoint or enter a room. Use F near a door to enter or return outside."
          : "Walk scan shows the loaded model."}{" "}
        Rooms uses an editable illustration. Its furnishings and instrument displays are examples. Use
        verified drawings for site or safety decisions.
      </p>
      {software && (
        <p className="tourNote">
          This browser is using software rendering. Resolution drops during movement and sharpens when
          you stop.
        </p>
      )}
    </>
  )
}
