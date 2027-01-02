import { useState } from "react"
import {
  ArrowLeftRight,
  Camera,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Crosshair,
  Edit3,
  Eye,
  Images,
  Info,
  MapPin,
  Pencil,
  Plus,
  Radio,
  RotateCcw,
  Ruler,
  ScanLine,
  X,
} from "lucide-react"
import {
  date,
  picture,
  type Layers,
  type Mark,
  type Pose,
  type Section,
  type Sensors,
  type Twin,
  type Vec,
} from "../types"
import { campusFor } from "../campuses"
import { CampusSources } from "../CampusSources"
import { Icon, Modal } from "../ui"
import { measureText } from "../operations/geometry"
import { readingAlarm } from "./Marks"

export type Panel = "layers" | "section" | "details" | "photos" | "marks"
interface Props {
  openViews: () => void
  panel: Panel
  setPanel: (v: Panel | null) => void
  twin: Twin
  sensors: Sensors
  layers: Layers
  setLayers: (l: Layers) => void
  section: Section | null
  setSection: (s: Section | null) => void
  edit: (m: Mark) => void
  focus: (v: Vec) => void
  pose: (p: Pose) => void
  pin: () => void
  calibrate: () => void
  rebuild: () => void
  rename: () => void
}

export function PanelContent(props: Props) {
  const { panel, setPanel, twin: p, layers, setLayers, section, setSection } = props
  const campus = campusFor(p)
  const { result: r, studio } = p
  const [photo, setPhoto] = useState<number | null>(null)
  const labels = {
    layers: "Layers",
    section: "Section cut",
    details: "Twin details",
    marks: "Annotations",
    photos: "Source photos",
  }
  const layerList: [keyof Layers, string][] = [
    ["grid", "Ground grid"],
    ["shadows", "Ground shadow"],
    ["pins", "Pins & measurements"],
  ]
  if (!p.sample) layerList.push(["cameras", "Camera positions"])
  if (!r) return null
  const currentPhoto = photo !== null && r.cameras.find((c) => c.id === photo)
  return (
    <aside className={"floatingPanel " + panel} aria-label={labels[panel]}>
      <div className="panelHead">
        {(panel === "marks" || panel === "photos") && (
          <Icon label="Back to details" onClick={() => setPanel("details")}>
            <ChevronLeft />
          </Icon>
        )}
        <h3>{labels[panel]}</h3>
        <Icon label="Close panel" onClick={() => setPanel(null)}>
          <X />
        </Icon>
      </div>
      {panel === "layers" && (
        <>
          {layerList.map(([key, label]) => (
            <button
              className="switchLine"
              key={key}
              role="switch"
              aria-checked={layers[key]}
              onClick={() => setLayers({ ...layers, [key]: !layers[key] })}
            >
              {label}
              <span className="switch" />
            </button>
          ))}
          <hr />
          <button className="panelOption" onClick={props.openViews}>
            <Bookmark /> Saved views <span>{studio.views?.length ?? 0}</span>
            <ChevronRight />
          </button>
          <button className="panelOption" onClick={() => setPanel("marks")}>
            <MapPin />
            Annotations <span>{studio.marks.length}</span>
            <ChevronRight />
          </button>
          <button className="panelOption" onClick={() => setPanel("details")}>
            <Info />
            Twin details
            <ChevronRight />
          </button>
        </>
      )}
      {panel === "section" && section && (
        <>
          <p className="helper">Slide a plane through the model to inspect the captured surfaces.</p>
          <div className="toggle">
            {(["x", "y", "z"] as const).map((axis) => (
              <button
                aria-pressed={axis === section.axis}
                key={axis}
                onClick={() => setSection({ ...section, axis })}
              >
                {axis.toUpperCase()} axis
              </button>
            ))}
          </div>
          <label className="rangeLabel">
            Cut position <span>{Math.round(section.value * 100)}%</span>
            <input
              aria-label="Cut position"
              type="range"
              min={0}
              max={100}
              value={Math.round(section.value * 100)}
              onChange={(e) => setSection({ ...section, value: Number(e.target.value) / 100 })}
            />
          </label>
          <div className="split">
            <button
              className="textButton"
              onClick={() => setSection({ ...section, flipped: !section.flipped })}
            >
              <ArrowLeftRight />
              Flip side
            </button>
            <button
              className="textButton subtle"
              onClick={() => {
                setSection(null)
                setPanel(null)
              }}
            >
              <RotateCcw />
              Remove cut
            </button>
          </div>
        </>
      )}
      {panel === "details" && (
        <>
          <div className="projectHeading">
            <img alt="" src={picture(p)} />
            <div>
              <b>{p.name}</b>
              <small>
                {p.category}
                {p.sample ? " · Sample" : " · " + date(p.created)}
              </small>
            </div>
            {!p.sample && p.role !== "viewer" && (
              <Icon label="Edit project" onClick={props.rename}>
                <Pencil />
              </Icon>
            )}
          </div>
          <dl className="stats">
            <div>
              <dt>Source</dt>
              <dd>
                {campus
                  ? "Campus study"
                  : p.sample
                    ? "Designed example"
                    : r.mode === "multi"
                      ? "Multi-view"
                      : "Depth estimate"}
              </dd>
            </div>
            {!p.sample && (
              <div>
                <dt>Aligned views</dt>
                <dd>
                  {r.registered} / {p.photos.length}
                </dd>
              </div>
            )}
            {r.error !== null && (
              <div>
                <dt title="Mean reprojection error">Reprojection error</dt>
                <dd>{r.error.toFixed(2)} px</dd>
              </div>
            )}
            <div>
              <dt>Mesh faces</dt>
              <dd>{r.faces.toLocaleString()}</dd>
            </div>
            <div>
              <dt>Cloud points</dt>
              <dd>{r.points.toLocaleString()}</dd>
            </div>
            <div>
              <dt>Model size</dt>
              <dd>{(r.size / 1048576).toFixed(1)} MB</dd>
            </div>
            <div>
              <dt>Scale</dt>
              <dd>
                {campus
                  ? "Estimated"
                  : studio.scale === null
                    ? "Relative"
                    : p.sample
                      ? "Example scale"
                      : "Calibrated"}
              </dd>
            </div>
          </dl>
          {r.note && (
            <p className="tip">
              <CircleHelp />
              {r.note}
            </p>
          )}
          {campus && <CampusSources campus={campus} />}
          {p.sample && !campus && (
            <p className="helper">
              An authored model for exploring the studio tools. Try a build with the factory’s rendered
              practice photos.
            </p>
          )}
          <button className="panelOption" onClick={() => setPanel("marks")}>
            <MapPin />
            Annotations<span>{studio.marks.length}</span>
            <ChevronRight />
          </button>
          {!p.sample && (
            <button className="panelOption" onClick={() => setPanel("photos")}>
              <Images />
              Source photos<span>{p.photos.length}</span>
              <ChevronRight />
            </button>
          )}
          <button disabled={p.role === "viewer"} className="panelOption" onClick={props.calibrate}>
            <Ruler />
            Set model scale
            <ChevronRight />
          </button>
          <button
            disabled={!!p.role && p.role !== "owner"}
            className="secondary full"
            onClick={props.rebuild}
          >
            {p.sample ? <ScanLine /> : <Plus />}
            {p.sample ? "Try practice build" : "Add photos & rebuild"}
          </button>
        </>
      )}
      {panel === "photos" && (
        <>
          <p className="helper">
            Open a photo to compare it with the model. A camera icon marks available viewpoints.
          </p>
          <div className="photoGrid">
            {p.photos.map((img) => (
              <button key={img.id} onClick={() => setPhoto(img.id)}>
                <img alt={"Source photo " + (img.id + 1)} src={picture(p, img.id)} />
                <span>{img.id + 1}</span>
                {r.cameras.some((c) => c.id === img.id) && <Camera />}
              </button>
            ))}
          </div>
          <button
            disabled={!!p.role && p.role !== "owner"}
            className="secondary full"
            onClick={props.rebuild}
          >
            <Plus />
            Add photos & rebuild
          </button>
          {photo !== null && (
            <Modal
              title={"Photo " + (photo + 1) + " of " + p.photos.length}
              close={() => setPhoto(null)}
              className="lightbox"
            >
              <img src={picture(p, photo, true)} alt={"Source photo " + (photo + 1)} />
              <div className="lightboxControls">
                <Icon
                  label="Previous photo"
                  onClick={() => setPhoto((photo + p.photos.length - 1) % p.photos.length)}
                  disabled={p.photos.length === 1}
                >
                  <ChevronLeft />
                </Icon>
                {currentPhoto ? (
                  <button
                    className="primary"
                    onClick={() => {
                      props.pose(currentPhoto)
                      setPhoto(null)
                      setPanel(null)
                    }}
                  >
                    <Eye />
                    View from here
                  </button>
                ) : (
                  <span className="helper">No matching camera</span>
                )}
                <Icon
                  label="Next photo"
                  disabled={p.photos.length === 1}
                  onClick={() => setPhoto((photo + 1) % p.photos.length)}
                >
                  <ChevronRight />
                </Icon>
              </div>
            </Modal>
          )}
        </>
      )}
      {panel === "marks" && (
        <>
          {studio.marks.length === 0 ? (
            <p className="helper">
              No annotations yet. Place a pin or use the ruler to save your first measurement.
            </p>
          ) : (
            studio.marks.map((m) => {
              const latest = props.sensors[m.id]?.history.at(-1)
              const alarm = latest && m.kind === "pin" && readingAlarm(m, latest.value)
              return (
                <div key={m.id} className="markRow">
                  {m.kind === "pin" ? m.state === "sensor" ? <Radio /> : <MapPin /> : <Ruler />}
                  <button onClick={() => props.edit(m)}>
                    <b>{m.label}</b>
                    <small className={alarm ? "alarm" : ""}>
                      {m.kind !== "pin"
                        ? measureText(m, studio)
                        : m.state === "sensor"
                          ? latest
                            ? latest.value + " " + m.unit
                            : "Waiting for readings"
                          : m.body || "View pin"}
                    </small>
                  </button>
                  <Icon label={"Focus " + m.label} onClick={() => props.focus(m.a)}>
                    <Crosshair />
                  </Icon>
                  <Icon label={"Edit " + m.label} onClick={() => props.edit(m)}>
                    <Edit3 />
                  </Icon>
                </div>
              )
            })
          )}
          <button disabled={p.role === "viewer"} className="secondary full" onClick={props.pin}>
            <Plus />
            Add a pin
          </button>
        </>
      )}
    </aside>
  )
}
