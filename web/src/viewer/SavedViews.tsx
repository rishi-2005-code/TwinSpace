import { Link } from "lucide-react"
import { bookmark } from "./links"
import { onDevice } from "../browser/urls"
import { useState } from "react"
import { ArrowDown, ArrowUp, Bookmark, ChevronLeft, Ellipsis, RefreshCw, Trash2, X } from "lucide-react"
import { uuid, niceError, type SavedView, type Studio, type Twin } from "../types"
import { ErrorLine, Icon, Spin } from "../ui"
import { changeViews, type ViewOp } from "./views"
import "./savedViews.css"

type Props = {
  twin: Twin
  save: (studio: Studio) => Promise<void>
  capture: () => Omit<SavedView, "id" | "name">
  go: (v: SavedView) => void
  back: () => void
  close: () => void
}
export function SavedViews({ twin, save, capture, go, back, close }: Props) {
  const [name, setName] = useState("")
  const [manage, setManage] = useState("")
  const [replacement, setReplacement] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [message, setMessage] = useState("")
  const views = twin.studio.views ?? [],
    editable = twin.role !== "viewer"
  async function copy(v: SavedView) {
    setError("")
    setMessage("")
    try {
      await navigator.clipboard.writeText(bookmark(location.href, twin.id, v.id))
      setMessage(
        twin.sample || onDevice
          ? "Bookmark copied. It opens in this browser profile."
          : "Link copied. Only project members can open it.",
      )
    } catch {
      setError("Allow clipboard access in a secure browser to copy a link.")
    }
  }
  async function write(op: () => ViewOp, success: string) {
    if (busy || !editable) return
    setBusy(true)
    setError("")
    setMessage("")
    try {
      const operation = op()
      await save(changeViews(twin.studio, operation))
      if (operation.action === "create") setName("")
      if (operation.action !== "move") setManage("")
      setMessage(success)
    } catch (e) {
      setError(niceError(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <aside className="floatingPanel savedViews" aria-label="Saved views">
      <div className="panelHead">
        <Icon label="Back to layers" disabled={busy} onClick={back}>
          <ChevronLeft />
        </Icon>
        <h3>Saved views</h3>
        <Icon label="Close panel" disabled={busy} onClick={close}>
          <X />
        </Icon>
      </div>
      <p className="helper">
        Keep the current angle, visible layers, render mode and section cut with the twin.
      </p>
      {editable && views.length < 24 && (
        <form
          className="saveAngle"
          onSubmit={(e) => {
            e.preventDefault()
            void write(
              () => ({ action: "create", view: { id: uuid(), name, ...capture() } }),
              "Current view saved",
            )
          }}
        >
          <input
            aria-label="View name"
            value={name}
            required
            maxLength={80}
            placeholder="Name this view"
            onChange={(e) => setName(e.target.value)}
          />
          <button className="primary" type="submit" disabled={busy || !name.trim()}>
            {busy ? <Spin /> : <Bookmark />}Save
          </button>
        </form>
      )}
      {views.length === 24 && <p className="helper">All 24 stops are in use.</p>}
      <ErrorLine text={error} />
      {message && (
        <p className="viewMessage" role="status">
          {message}
        </p>
      )}
      {!views.length && <p className="helper">No saved views yet.</p>}
      {views.map((v, i) => (
        <div className="viewItem" key={v.id}>
          <div className="viewItemTop">
            <button className="openAngle" disabled={busy} onClick={() => go(v)}>
              <em>{i + 1}</em>
              <span>
                <b>{v.name}</b>
                <small>
                  {v.mode === "model" ? "3D model" : v.mode === "points" ? "Point cloud" : "Wireframe"}
                  {v.section
                    ? " · " +
                      v.section.axis.toUpperCase() +
                      " cut " +
                      Math.round(v.section.value * 100) +
                      "%"
                    : ""}
                </small>
              </span>
            </button>
            <Icon label={"Copy link to " + v.name} onClick={() => void copy(v)}>
              <Link />
            </Icon>
            {editable && (
              <Icon
                label={"Manage " + v.name}
                disabled={busy}
                aria-expanded={manage === v.id}
                onClick={() => {
                  setManage(manage === v.id ? "" : v.id)
                  setReplacement(v.name)
                  setMessage("")
                  setError("")
                }}
              >
                <Ellipsis />
              </Icon>
            )}
          </div>
          {manage === v.id && editable && (
            <div className="viewEdit">
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  void write(() => ({ action: "rename", id: v.id, name: replacement }), "View renamed")
                }}
              >
                <input
                  aria-label="Rename view"
                  value={replacement}
                  required
                  maxLength={80}
                  onChange={(e) => setReplacement(e.target.value)}
                />
                <button
                  type="submit"
                  className="secondary"
                  disabled={busy || !replacement.trim() || replacement.trim() === v.name}
                >
                  Rename
                </button>
              </form>
              <div className="angleButtons">
                <Icon
                  label="Move view up"
                  disabled={busy || !i}
                  onClick={() => void write(() => ({ action: "move", id: v.id, delta: -1 }), "Moved up")}
                >
                  <ArrowUp />
                </Icon>
                <Icon
                  label="Move view down"
                  disabled={busy || i === views.length - 1}
                  onClick={() =>
                    void write(() => ({ action: "move", id: v.id, delta: 1 }), "Moved down")
                  }
                >
                  <ArrowDown />
                </Icon>
                <button
                  className="textButton"
                  disabled={busy}
                  onClick={() => {
                    if (window.confirm("Replace this view with the current camera and layers?"))
                      void write(
                        () => ({ action: "replace", view: { id: v.id, name: v.name, ...capture() } }),
                        "View updated",
                      )
                  }}
                >
                  <RefreshCw />
                  Update
                </button>
                <Icon
                  label="Delete view"
                  disabled={busy}
                  onClick={() => {
                    if (window.confirm("Delete the saved view “" + v.name + "”?"))
                      void write(() => ({ action: "remove", id: v.id }), "View deleted")
                  }}
                >
                  <Trash2 />
                </Icon>
              </div>
            </div>
          )}
        </div>
      ))}
    </aside>
  )
}
