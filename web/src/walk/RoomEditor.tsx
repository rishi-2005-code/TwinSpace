import { useMemo, useRef, useState } from "react"
import { Check, ImagePlus, Trash2, X } from "lucide-react"
import { ErrorLine, Icon, Modal, Spin } from "../ui"
import { niceError, picture, type Twin } from "../types"
import { onDevice } from "../browser/urls"
import { furnishings, revise, validateRooms, type Room } from "./rooms"
import { prepareRoomPhoto, roomPhoto, proportions, canSurround } from "./images"

type Props = {
  twin: Twin
  list: Room[]
  initial: Room
  close: () => void
  save: (rooms: Room[], target: string | null) => Promise<void>
}

export function RoomEditor({ twin, list, initial, close, save }: Props) {
  const [room, setRoom] = useState(initial)
  const [busy, setBusy] = useState(false),
    [problem, setProblem] = useState("")
  const [remove, setRemove] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  const index = list.findIndex((r) => r.id === initial.id)
  const [place, setPlace] = useState(index < 0 ? list.length : index)
  const edit = index >= 0
  const preview = roomPhoto(twin, room)
  const ratio = useMemo(() => proportions(twin, room), [twin, room.jpeg, room.source])
  const bytes = list
    .filter((r) => r.id !== room.id)
    .reduce((n, r) => n + (r.jpeg?.length ?? 0), room.jpeg?.length ?? 0)
  function update(fields: Partial<Room>) {
    setProblem("")
    setRoom((r) => ({ ...r, ...fields }))
  }
  async function addPhoto(img: File) {
    setProblem("")
    setBusy(true)
    try {
      const jpeg = await prepareRoomPhoto(img)
      update({ jpeg, source: null, panorama: false })
    } catch (e) {
      setProblem(niceError(e))
    } finally {
      setBusy(false)
    }
  }
  async function submit(erase = false) {
    if (busy) return
    setProblem("")
    setBusy(true)
    try {
      let next: Room[]
      if (erase) next = list.filter((r) => r.id !== initial.id)
      else {
        const changed = revise(list, room, twin.photos.length)
        const own = changed.find((r) => r.id === room.id)!
        next = changed.filter((r) => r !== own)
        next.splice(place, 0, own)
        if (room.panorama && !canSurround(ratio)) throw new Error("Choose a 2:1 panorama.")
      }
      validateRooms(next, twin.photos.length)
      await save(next, erase ? null : room.id)
    } catch (e) {
      setProblem(
        e instanceof DOMException && e.name === "QuotaExceededError"
          ? "Storage is full. Remove a room photo or free some browser storage."
          : niceError(e),
      )
      setBusy(false)
    }
  }
  if (remove)
    return (
      <Modal title="Remove room?" close={() => setRemove(false)} locked={busy}>
        <p className="tourNote">
          This removes {initial.name} and its attached room photo from the layout. Your original scan and
          project photos stay available.
        </p>
        <ErrorLine text={problem} />
        <footer>
          <button className="secondary" onClick={() => setRemove(false)} disabled={busy}>
            Cancel
          </button>
          <button className="danger" onClick={() => void submit(true)} disabled={busy}>
            {busy ? <Spin /> : <Trash2 />}Remove room
          </button>
        </footer>
      </Modal>
    )
  return (
    <Modal title={edit ? "Edit room" : "Add room"} close={close} className="roomEditor" locked={busy}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
      >
        <fieldset disabled={busy}>
          <label>
            Room name
            <input
              data-focus
              required
              value={room.name}
              maxLength={60}
              placeholder="e.g. Conference room"
              onChange={(e) => update({ name: e.target.value })}
            />
          </label>
          <div className="formRow">
            <label>
              Furnishings
              <select value={room.use} onChange={(e) => update({ use: e.target.value as Room["use"] })}>
                {furnishings.map((value) => (
                  <option key={value}>{value}</option>
                ))}
              </select>
            </label>
            <label>
              Door position
              <select value={place} onChange={(e) => setPlace(Number(e.target.value))}>
                {Array.from({ length: list.length + (edit ? 0 : 1) }, (_, i) => (
                  <option key={i} value={i}>
                    {String(i + 1).padStart(2, "0")} · {i % 2 ? "Right" : "Left"}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="formRow">
            {(["width", "depth"] as const).map((key) => (
              <label key={key}>
                {key === "width" ? "Width" : "Depth"} (m)
                <input
                  type="number"
                  inputMode="decimal"
                  required
                  value={room[key] || ""}
                  min={5}
                  max={14}
                  step="any"
                  onChange={(e) => update({ [key]: e.target.valueAsNumber })}
                />
              </label>
            ))}
          </div>
          <p className="tourNote">
            Each side can be 5–14 m. Changing a door position reorders the rooms along the corridor.
          </p>
          <section className="roomCapture">
            <h3>
              Interior photo <small>Optional</small>
            </h3>
            {preview && (
              <div className="roomPreview">
                <img alt="Current interior" src={preview} />
                <Icon
                  label="Remove room photo"
                  onClick={() => update({ jpeg: null, source: null, panorama: false })}
                >
                  <X />
                </Icon>
              </div>
            )}
            <input
              type="file"
              aria-label="Room photo file"
              ref={file}
              hidden
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => {
                const chosen = e.target.files?.[0]
                e.target.value = ""
                if (chosen) void addPhoto(chosen)
              }}
            />
            <button type="button" className="secondary" onClick={() => file.current?.click()}>
              <ImagePlus />
              {preview ? "Replace photo" : "Upload interior photo"}
            </button>
            {twin.photos.length > 0 && (
              <>
                <p className="tourNote">Or select a photo from this project</p>
                <div className="roomChoices" aria-label="Project photos">
                  {twin.photos.map((f) => (
                    <button
                      type="button"
                      key={f.id}
                      aria-label={"Use project photo " + (f.id + 1)}
                      aria-pressed={room.source === f.id}
                      onClick={() => update({ source: f.id, jpeg: null, panorama: false })}
                    >
                      <img alt="" loading="lazy" src={picture(twin, f.id)} />
                      <span>{f.id + 1}</span>
                      {room.source === f.id && <Check />}
                    </button>
                  ))}
                </div>
              </>
            )}
            {preview && canSurround(ratio) && (
              <label className="checkLabel">
                <input
                  type="checkbox"
                  checked={room.panorama}
                  onChange={(e) => update({ panorama: e.target.checked })}
                />
                This is a 360° equirectangular panorama
              </label>
            )}
            <p className="tourNote">
              {preview
                ? room.panorama
                  ? "Open this photo in the room to look around."
                  : "Shown on the far wall and available to open full screen."
                : "Choose a JPG, PNG or WebP up to 32 MB. A 360° panorama needs a 2:1 aspect ratio."}{" "}
              {twin.sample || onDevice
                ? "Stored in this browser."
                : "Saved with this project and visible to its members."}
            </p>
            {bytes > 0 && (
              <div className="tourQuota">
                <meter min={0} max={3600000} value={bytes} aria-label="Room photo storage" />
                {Math.ceil(bytes / 36000)}% of room photo storage
              </div>
            )}
          </section>
        </fieldset>
        <ErrorLine text={problem} />
        <footer>
          {edit && list.length > 1 && (
            <Icon
              label="Remove room"
              className="tourTrash"
              onClick={() => setRemove(true)}
              disabled={busy}
            >
              <Trash2 />
            </Icon>
          )}
          <button type="button" className="secondary" onClick={close} disabled={busy}>
            Cancel
          </button>
          <button className="primary" type="submit" disabled={busy}>
            {busy ? <Spin /> : <Check />}
            {edit ? "Save room" : "Add room"}
          </button>
        </footer>
      </form>
    </Modal>
  )
}
