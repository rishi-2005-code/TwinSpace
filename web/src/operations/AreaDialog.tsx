import { useState } from "react"
import { Pentagon, Trash2 } from "lucide-react"
import { type Area, type Studio, type Twin, niceError } from "../types"
import { Icon, Modal, Spin, ErrorLine } from "../ui"
import { corners, polygon, dimensions } from "./geometry"

export function AreaDialog({
  area,
  twin,
  close,
  save,
}: {
  area: Area
  twin: Twin
  close: () => void
  save: (s: Studio) => Promise<void>
}) {
  const [name, setName] = useState(area.label)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [removing, setRemoving] = useState(false)
  const studio = twin.studio
  const current = studio.marks.find((m) => m.id === area.id)
  const metrics = polygon(corners(area))
  const readOnly = twin.role === "viewer"
  async function persist(remove = false) {
    if (readOnly || busy) return
    setBusy(true)
    try {
      if (!remove && (!name.trim() || metrics.error))
        throw new Error(metrics.error || "Enter an area name.")
      const next = { ...area, label: name.trim() }
      const marks = remove
        ? studio.marks.filter((m) => m.id !== area.id)
        : current
          ? studio.marks.map((m) => (m.id === area.id ? next : m))
          : [...studio.marks, next]
      await save({ ...studio, marks })
      close()
    } catch (e) {
      setError(niceError(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal title="Area measurement" close={close} locked={busy}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void persist(removing)
        }}
      >
        <label>
          Area name
          <input
            data-focus
            required
            maxLength={80}
            value={name}
            onChange={(e) => setName(e.target.value)}
            disabled={readOnly || removing}
          />
        </label>
        <div className="areaStats">
          <div>
            <small>Planar area</small>
            <strong>{dimensions(metrics.area, studio, 2)}</strong>
          </div>
          <div>
            <small>Perimeter</small>
            <strong>{dimensions(metrics.perimeter, studio)}</strong>
          </div>
        </div>
        <p className="helper">
          Area projects the {area.points.length + 1} corners onto their common plane. Perimeter follows
          the 3D edges. {studio.scale === null ? "Use Set model scale to see physical units." : ""}
        </p>
        {metrics.uneven && (
          <p className="tip">
            These points are uneven. The projected area can differ from the actual surface area.
          </p>
        )}
        {removing && <p className="errorLine">Delete this area measurement?</p>}
        <ErrorLine text={error} />
        <footer>
          {current && !readOnly && !removing && (
            <Icon
              className="dangerText removeMark"
              label="Delete area"
              onClick={() => setRemoving(true)}
            >
              <Trash2 />
            </Icon>
          )}
          <button
            className="secondary"
            type="button"
            onClick={() => (removing ? setRemoving(false) : close())}
          >
            {removing ? "Keep" : readOnly ? "Done" : "Cancel"}
          </button>
          {!readOnly && (
            <button className={removing ? "danger" : "primary"} disabled={busy} type="submit">
              {busy ? <Spin /> : <Pentagon />}
              {removing ? "Delete" : "Save area"}
            </button>
          )}
        </footer>
      </form>
    </Modal>
  )
}
