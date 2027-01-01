import { useEffect, useRef, useState } from "react"
import {
  Archive,
  TriangleAlert,
  Camera,
  CheckCircle2,
  ChevronRight,
  CloudUpload,
  FileImage,
  FolderInput,
  ImagePlus,
  Images,
  Info,
  Plus,
  RotateCcw,
  Upload,
  X,
} from "lucide-react"
import { onDevice } from "./browser/urls"
import { exactCopies, type Item } from "./capture/files"
import { photoConcern } from "./operations/coverage"
import { upload } from "./api"
import { categories, niceError, picture, type Category, type Twin } from "./types"
import { ErrorLine, Icon, Modal, Spin } from "./ui"

export const accept =
  "image/jpeg,image/png,image/webp,image/avif,image/heic,image/heif,image/tiff,.heic,.heif,.tif,.tiff"
const maxPhotos = 80
const mb = 1024 * 1024
export type Draft = { files: File[]; source?: Twin; practice?: boolean }

export function UploadBox({ onFiles, guide }: { onFiles: (files: File[]) => void; guide: () => void }) {
  const input = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  return (
    <section className="newTwin">
      <h2>Create a twin</h2>
      <p>
        {onDevice
          ? "Build a 3D model in your browser. Photos stay on this device."
          : "Turn photos of your space into an interactive 3D model."}
      </p>
      <input
        type="file"
        hidden
        multiple
        ref={input}
        accept={accept}
        aria-label="Upload building photos"
        onChange={(e) => {
          if (e.target.files?.length) onFiles([...e.target.files])
          e.target.value = ""
        }}
      />
      <div
        className={"dropzone " + (dragging ? "dragging" : "")}
        onDragOver={(e) => {
          e.preventDefault()
          setDragging(true)
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false)
        }}
        onDrop={(e) => {
          e.preventDefault()
          e.stopPropagation()
          setDragging(false)
          if (e.dataTransfer.files.length) onFiles([...e.dataTransfer.files])
        }}
        onClick={() => input.current?.click()}
      >
        <div className="photoStack" aria-hidden>
          <img src="/samples/atrium/cover.webp" alt="" draggable="false" />
          <img src="/samples/foundry/cover.webp" alt="" draggable="false" />
          <img src="/samples/villa/cover.webp" alt="" draggable="false" />
          <span>
            <Plus size={15} />
          </span>
        </div>
        <b>{dragging ? "Release to add photos" : "Drop photos here"}</b>
        <span>{onDevice ? "JPG, PNG, WebP or AVIF" : "JPG, PNG, HEIC or WebP"}</span>
        <button className="primary uploadButton" type="button">
          <Upload />
          Upload photos
        </button>
      </div>
      <button className="captureLink" onClick={guide}>
        <Camera /> Photo capture tips <ChevronRight />
      </button>
    </section>
  )
}

// Reuse the decoded thumbnail source. A warning must never prevent an upload.
function checkPhoto(img: HTMLImageElement) {
  try {
    const factor = Math.min(1, 360 / Math.max(img.naturalWidth, img.naturalHeight))
    const canvas = document.createElement("canvas")
    const w = (canvas.width = Math.max(1, Math.round(img.naturalWidth * factor)))
    const h = (canvas.height = Math.max(1, Math.round(img.naturalHeight * factor)))
    const ctx = canvas.getContext("2d")
    if (!ctx || Math.min(w, h) < 8) return ""
    ctx.drawImage(img, 0, 0, w, h)
    return photoConcern(ctx.getImageData(0, 0, w, h).data, w, h)
  } catch {
    return ""
  }
}
function Thumb({
  file,
  index,
  remove,
  first,
  issue,
  checked,
}: {
  issue: string | undefined
  checked: (warning: string) => void
  file: File | string
  index: number
  remove: () => void
  first: () => void
}) {
  const [url, setUrl] = useState("")
  const [broken, setBroken] = useState(false)
  useEffect(() => {
    setBroken(false)
    if (typeof file === "string") {
      setUrl(file)
      return
    }
    const u = URL.createObjectURL(file)
    setUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [file])
  return (
    <div className="uploadThumb">
      <button
        type="button"
        className="leadChoice"
        title={index === 0 ? "First photo" : "Make first photo"}
        aria-label={"Make photo " + (index + 1) + " first"}
        onClick={first}
      >
        {broken ? (
          <FileImage />
        ) : url ? (
          <img
            src={url}
            onLoad={(e) => {
              if (issue === undefined) checked(checkPhoto(e.currentTarget))
            }}
            onError={() => setBroken(true)}
            alt={"Photo " + (index + 1)}
          />
        ) : (
          <Spin />
        )}
        <span>{index + 1}</span>
      </button>
      {issue && (
        <span className="photoConcern" role="img" aria-label={issue} title={issue}>
          <TriangleAlert />
        </span>
      )}
      <Icon label={"Remove photo " + (index + 1)} onClick={remove}>
        <X />
      </Icon>
    </div>
  )
}

interface Props {
  restore: () => void
  draft: Draft
  close: () => void
  created: (t: Twin) => void
  number: number
}

export function UploadDialog({ draft, close, created, number, restore }: Props) {
  const source = draft.source
  const next = useRef(100)
  const [name, setName] = useState(
    source ? source.name.slice(0, 68) + " · Rebuild" : draft.practice ? "Northline scan" : "",
  )
  const [category, setCategory] = useState<Category>(
    source?.category || (draft.practice ? "Industrial" : "Other"),
  )
  const [items, setItems] = useState<Item[]>(
    () => source?.photos.map((p) => ({ id: p.id, retained: p.id, file: picture(source, p.id) })) ?? [],
  )
  const [copies, setCopies] = useState(new Map<number, number>())
  useEffect(() => {
    const controller = new AbortController()
    setCopies(new Map())
    void exactCopies(items, controller.signal).then((result) => {
      if (!controller.signal.aborted) setCopies(result)
    })
    return () => controller.abort()
  }, [items])
  const [warnings, setWarnings] = useState<Record<number, string>>({})
  const [error, setError] = useState("")
  const [loading, setLoading] = useState(false)
  const [progress, setProgress] = useState<number | null>(null)
  const [activeDrop, setActiveDrop] = useState(false)
  const [practice, setPractice] = useState(!!draft.practice)
  const input = useRef<HTMLInputElement>(null)
  const camera = useRef<HTMLInputElement>(null)
  const abort = useRef<AbortController | null>(null)
  const busy = loading || progress !== null

  function add(files: File[]) {
    setError("")
    const incoming: Item[] = []
    for (const f of files) {
      if (
        !/\.(jpe?g|png|webp|heif|heic|tiff?|avif)$/i.test(f.name) &&
        !accept.split(",").includes(f.type)
      ) {
        setError(
          onDevice
            ? "Choose a browser-readable photo such as JPEG, PNG, AVIF or WebP."
            : "Choose still images in JPEG, PNG, HEIC, AVIF, TIFF or WebP format.",
        )
        continue
      }
      if (f.size > 32 * mb) {
        setError("Each photo must be 32 MB or smaller.")
        continue
      }
      if (!f.size) {
        setError("An empty file was skipped.")
        continue
      }
      if (items.length + incoming.length >= maxPhotos) {
        setError("Use up to 80 photos per build. Extra files were skipped.")
        break
      }
      incoming.push({ id: next.current++, file: f })
    }
    if (incoming.length) setItems((prev) => [...prev, ...incoming])
  }
  async function practicePhotos() {
    setLoading(true)
    setError("")
    const ctl = (abort.current = new AbortController())
    try {
      const files = await Promise.all(
        Array.from({ length: 24 }, async (_, i) => {
          const filename = String(i + 1).padStart(2, "0") + ".jpg"
          const r = await fetch("/samples/foundry/practice/" + filename, { signal: ctl.signal })
          if (!r.ok) throw new Error("Practice photos are unavailable. Please retry.")
          return new File([await r.blob()], filename, { type: "image/jpeg" })
        }),
      )
      add(files)
      setPractice(true)
      setCategory("Industrial")
      setName("Northline scan")
    } catch (e) {
      if (!ctl.signal.aborted) setError(niceError(e))
    } finally {
      setLoading(false)
    }
  }
  useEffect(() => {
    if (draft.practice) void practicePhotos()
    else if (draft.files.length) add(draft.files)
    return () => abort.current?.abort()
  }, [])

  const size = items.reduce((sum, i) => sum + (i.file instanceof File ? i.file.size : 0), 0)
  const count = items.length
  const flagged = items.flatMap((item, i) =>
    warnings[item.id] ? ["Photo " + (i + 1) + " · " + warnings[item.id]] : [],
  )
  const tooBig = size > 512 * mb
  const build = async () => {
    if (!items.length || tooBig || busy) return
    const form = new FormData()
    form.set("name", name.trim() || "Untitled twin " + number)
    form.set("category", category)
    if (source) {
      form.set("source", source.id)
      form.set(
        "retain",
        JSON.stringify(items.filter((i) => i.retained !== undefined).map((i) => i.retained)),
      )
    }
    for (const item of items) if (item.file instanceof File) form.append("photos", item.file)
    setProgress(0)
    setError("")
    abort.current = new AbortController()
    try {
      const repeated = await exactCopies(items, abort.current.signal)
      if (abort.current.signal.aborted) throw new Error("Cancelled.")
      if (repeated.size) {
        setCopies(repeated)
        throw new Error("Remove exact copies before building. The first instance of each photo is kept.")
      }
      created(await upload(form, setProgress, abort.current.signal))
    } catch (e) {
      setError(niceError(e))
      setProgress(null)
    }
  }
  const change = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!busy && e.target.files) add([...e.target.files])
    e.target.value = ""
  }
  return (
    <Modal
      title={source ? "Rebuild with photos" : "Create a digital twin"}
      close={close}
      locked={progress !== null}
      description={
        source
          ? "Build a new version. The original twin and its annotations stay intact."
          : "Add one photo for a depth preview or overlapping views for a 3D reconstruction."
      }
      className="uploadModal"
    >
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void build()
        }}
      >
        <fieldset disabled={busy}>
          <div className="formRow">
            <label>
              Twin name
              <input
                value={name}
                maxLength={80}
                onChange={(e) => setName(e.target.value)}
                placeholder={"Untitled twin " + number}
                data-focus
              />
            </label>
            <label>
              Space type
              <select value={category} onChange={(e) => setCategory(e.target.value as Category)}>
                {categories.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
          </div>
          <input
            type="file"
            ref={input}
            multiple
            accept={accept}
            hidden
            onChange={change}
            aria-label="Choose more photos"
          />
          <input
            type="file"
            ref={camera}
            accept="image/*"
            capture="environment"
            hidden
            onChange={change}
            aria-label="Take a photo"
          />
          <div className="uploadCaption">
            <b>Photos {count > 0 && "(" + count + ")"}</b>
            {count > 0 && (
              <button
                type="button"
                className="textButton subtle"
                onClick={() => {
                  setItems([])
                  setError("")
                  setPractice(false)
                }}
              >
                <RotateCcw />
                Clear all
              </button>
            )}
          </div>
          <div
            className={"uploadTray " + (activeDrop ? "dragging" : "")}
            onDragOver={(e) => {
              e.preventDefault()
              setActiveDrop(true)
            }}
            onDragLeave={() => setActiveDrop(false)}
            onDrop={(e) => {
              e.preventDefault()
              e.stopPropagation()
              setActiveDrop(false)
              if (!busy) add([...e.dataTransfer.files])
            }}
          >
            {loading ? (
              <div className="loadingPractice">
                <Spin />
                Loading practice views…
              </div>
            ) : count === 0 ? (
              <button type="button" className="largePicker" onClick={() => input.current?.click()}>
                <CloudUpload />
                <b>Choose photos or drop them here</b>
                <span>Up to 80 images, 32 MB each</span>
              </button>
            ) : (
              <div className="thumbGrid">
                {items.map((item, i) => (
                  <Thumb
                    key={item.id}
                    file={item.file}
                    index={i}
                    issue={warnings[item.id]}
                    checked={(issue) => {
                      if (issue) setWarnings((prev) => ({ ...prev, [item.id]: issue }))
                    }}
                    remove={() => {
                      setItems((prev) => prev.filter((x) => x.id !== item.id))
                      setError("")
                    }}
                    first={() => {
                      if (item.retained === undefined && items.some((p) => p.retained !== undefined)) {
                        setError("Retained photos come first. Remove them to start with a new photo.")
                        return
                      }
                      setItems((prev) => [item, ...prev.filter((x) => x.id !== item.id)])
                    }}
                  />
                ))}
                {count < 80 && (
                  <button className="addPhoto" type="button" onClick={() => input.current?.click()}>
                    <ImagePlus />
                    Add
                  </button>
                )}
              </div>
            )}
          </div>
          <div className="uploadMeta">
            <span>
              {size
                ? (size / mb).toFixed(1) + " / 512 MB"
                : onDevice
                  ? "JPG, PNG, WebP, AVIF"
                  : "JPG, PNG, HEIC, WebP, AVIF, TIFF"}
            </span>
            <button
              type="button"
              className="textButton cameraInput"
              onClick={() => camera.current?.click()}
            >
              <Camera />
              Take photo
            </button>
          </div>
          {!!copies.size && (
            <div className="photoReview" role="status">
              <b>
                {copies.size} exact {copies.size === 1 ? "copy" : "copies"} found
              </b>
              <p>
                Photos{" "}
                {[...copies.keys()].map((id) => items.findIndex((i) => i.id === id) + 1).join(", ")}{" "}
                repeat earlier files. Keep the first of each.
              </p>
              <button
                type="button"
                className="textButton"
                onClick={() => {
                  setItems(items.filter((item) => !copies.has(item.id)))
                  setError("")
                }}
              >
                Remove exact copies
              </button>
            </div>
          )}
          {flagged.length > 0 && (
            <details className="photoReview">
              <summary>
                Review {flagged.length} {flagged.length === 1 ? "photo" : "photos"} for image quality
              </summary>
              <p>Check these views for blur or exposure. You can still build the twin.</p>
              <ul>
                {flagged.map((issue) => (
                  <li key={issue}>{issue}</li>
                ))}
              </ul>
            </details>
          )}
          {count === 0 && !loading && !source ? (
            <button className="optionLine" type="button" onClick={practicePhotos}>
              <Images />
              <span>
                <b>Try 24 practice photos</b>
                <small>Rendered views of Northline Works</small>
              </span>
              <ChevronRight />
            </button>
          ) : (
            !loading && (
              <div className="tip">
                {count >= 6 ? <CheckCircle2 /> : <Info />}
                <span>
                  {count === 1
                    ? "A single photo estimates the visible surface. Hidden sides won’t be reconstructed."
                    : practice
                      ? "Practice images are rendered views. This build runs the full reconstruction pipeline."
                      : count > (onDevice ? 12 : 26)
                        ? "Keep photos in walking order. Large sets match nearby views to speed up processing."
                        : "Aim for 70% overlap. Unseen areas can have gaps. Select a thumbnail to make it first."}
                </span>
              </div>
            )
          )}
          {onDevice && count === 0 && !loading && !source && (
            <button className="textButton restoreLink" type="button" onClick={restore}>
              <Archive />
              Restore a .twinspace backup
            </button>
          )}
        </fieldset>
        <ErrorLine
          text={tooBig ? "Remove some photos to stay within the 512 MB upload limit." : error}
        />
        {progress !== null ? (
          <div className="progressBlock" aria-live="polite">
            <span>
              {progress < 100
                ? (onDevice ? "Preparing photos · " : "Uploading photos · ") + progress + "%"
                : onDevice
                  ? "Saving photos on this device…"
                  : "Checking and preparing images…"}
            </span>
            <progress value={progress} max={100} />
          </div>
        ) : null}
        <footer>
          <button
            type="button"
            className="secondary"
            onClick={() => (progress !== null ? abort.current?.abort() : close())}
          >
            {progress !== null && !onDevice ? "Cancel upload" : "Cancel"}
          </button>
          <button className="primary" disabled={busy || !count || tooBig}>
            {busy ? <Spin /> : <FolderInput />}
            {progress !== null ? (onDevice ? "Preparing…" : "Uploading…") : "Build twin"}
          </button>
        </footer>
      </form>
    </Modal>
  )
}
