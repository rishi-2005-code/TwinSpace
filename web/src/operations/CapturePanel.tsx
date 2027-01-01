import { Camera, ScanLine, Ruler, TriangleAlert } from "lucide-react"
import { type Twin, type Pose } from "../types"
import { coverage } from "./coverage"

export function CapturePanel({
  twin,
  camera,
  rebuild,
  calibrate,
}: {
  twin: Twin
  camera: (p: Pose) => void
  rebuild: () => void
  calibrate: () => void
}) {
  const result = twin.result!
  const { gap, notes, cameras } = coverage(twin)
  const [lo, hi] = result.bounds
  const xs = [lo[0], hi[0], ...cameras.map((p) => p.position[0])],
    zs = [lo[2], hi[2], ...cameras.map((p) => p.position[2])]
  const r = Math.min(
    440 / (Math.max(...xs) - Math.min(...xs) || 1),
    215 / (Math.max(...zs) - Math.min(...zs) || 1),
  )
  const X = (x: number) => 250 + (x - (Math.min(...xs) + Math.max(...xs)) / 2) * r
  const Z = (z: number) => 135 + (z - (Math.min(...zs) + Math.max(...zs)) / 2) * r
  return (
    <div className="capturePanel">
      <div className="qualityView">
        <h3>
          Camera positions <span>Top view</span>
        </h3>
        {cameras.length ? (
          <>
            <svg
              viewBox="0 0 500 270"
              className="captureMap"
              aria-label="Capture positions and viewing direction"
            >
              <rect
                x={X(lo[0])}
                y={Z(lo[2])}
                width={Math.abs(hi[0] - lo[0]) * r}
                height={Math.abs(hi[2] - lo[2]) * r}
                stroke="#7d6ed0"
                strokeDasharray="5 3"
                fill="#eeebff"
              />
              {cameras.map((p) => {
                const angle = (Math.atan2(p.direction[2], p.direction[0]) * 180) / Math.PI
                return (
                  <g
                    key={p.id}
                    role="button"
                    tabIndex={0}
                    aria-label={"View from camera " + (p.id + 1)}
                    onClick={() => camera(p)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault()
                        camera(p)
                      }
                    }}
                    transform={`translate(${X(p.position[0])} ${Z(p.position[2])})`}
                  >
                    <title>Photo {p.id + 1}</title>
                    <path d="M 0 0 L 24 -10 L 24 10 Z" fill="#7459f933" transform={`rotate(${angle})`} />
                    <circle r="8.5" stroke="#fff" fill="#6f54e8" strokeWidth={1.3} />
                    <text y=".36em" fill="#fff" fontSize="9" fontWeight="650" textAnchor="middle">
                      {p.id + 1}
                    </text>
                  </g>
                )
              })}
            </svg>
            <p>Pick a camera to revisit its view. The dashed rectangle marks the model bounds.</p>
          </>
        ) : (
          <div className="opsEmpty">
            <Camera />
            <b>No solved camera path</b>
            <p>
              {twin.sample
                ? "The sample is an authored model."
                : "A single view can estimate only the visible surface."}
            </p>
          </div>
        )}
      </div>
      <div>
        <h3>Reconstruction checks</h3>
        <dl className="stats">
          <div>
            <dt>Aligned photos</dt>
            <dd>{twin.sample ? "Sample" : result.registered + " of " + twin.photos.length}</dd>
          </div>
          <div>
            <dt>Shared landmarks</dt>
            <dd>{result.tracks ? result.tracks.toLocaleString() : "—"}</dd>
          </div>
          <div>
            <dt>Mean projection error</dt>
            <dd>{result.error === null ? "—" : result.error.toFixed(2) + " px"}</dd>
          </div>
          <div>
            <dt>Largest camera gap</dt>
            <dd>{gap === null ? "—" : gap + "°"}</dd>
          </div>
          <div>
            <dt>Scale</dt>
            <dd>{twin.studio.scale === null ? "Relative" : twin.sample ? "Example" : "Calibrated"}</dd>
          </div>
        </dl>
        {gap !== null && (
          <p className="helper">
            Gap measures camera bearings around the model center. It cannot verify surface completeness
            or dimensional accuracy.
          </p>
        )}
        {notes.map((note) => (
          <p key={note} className="checkNote">
            <TriangleAlert />
            {note}
          </p>
        ))}
        <div className="rowActions">
          {twin.role !== "viewer" && (
            <button className="secondary" onClick={calibrate}>
              <Ruler />
              Set model scale
            </button>
          )}
          {(!twin.role || twin.role === "owner") && (
            <button className="secondary" onClick={rebuild}>
              <ScanLine />
              {twin.sample ? "Practice build" : "Add photos"}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
