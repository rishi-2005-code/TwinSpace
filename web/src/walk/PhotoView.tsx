import { useEffect, useRef, useState } from "react"
import { ArrowLeft, Image as ImageIcon, Minus, Plus, RotateCcw, Scan } from "lucide-react"
import { Spin } from "../ui"
import { clamp } from "./motion"
import { level, surround } from "./panorama"

type Props = { name: string; url: string; panorama: boolean; back: () => void }

export function PhotoView({ name, url, panorama, back }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null),
    box = useRef<HTMLDivElement>(null)
  const [notice, setNotice] = useState("Loading photo")
  const buttons = useRef<(action: "in" | "out" | "home") => void>(() => {})
  useEffect(() => {
    const el = canvas.current!,
      holder = box.current!
    const draw = el.getContext("2d", { alpha: false })!
    const input = new Image()
    let src: ImageData | undefined, frame: ImageData | undefined
    let disabled = false,
      request = 0,
      timer = 0,
      preview = false,
      zoom = 1,
      dx = 0,
      dy = 0,
      view = level()
    const controller = new AbortController(),
      { signal } = controller
    const contacts = new Map<number, { x: number; y: number }>()
    function update() {
      request = 0
      if (!src || disabled) return
      const w = holder.clientWidth,
        h = holder.clientHeight
      if (!w || !h) return
      const ratio = Math.min(devicePixelRatio || 1, (panorama && preview ? 688 : 1800) / Math.max(w, h))
      const W = Math.round(w * ratio),
        H = Math.round(h * ratio)
      if (el.width !== W || el.height !== H) {
        el.width = W
        el.height = H
        frame = undefined
      }
      if (panorama) {
        frame ??= draw.createImageData(W, H)
        surround(src, frame, view)
        draw.putImageData(frame, 0, 0)
      } else {
        const factor = Math.min(W / src.width, H / src.height) * zoom
        const width = src.width * factor,
          height = src.height * factor
        dx = clamp(dx, -Math.max(0, width - W) / 2, Math.max(0, width - W) / 2)
        dy = clamp(dy, -Math.max(0, height - H) / 2, Math.max(0, height - H) / 2)
        draw.fillStyle = "#0b0f16"
        draw.fillRect(0, 0, W, H)
        draw.drawImage(input, (W - width) / 2 + dx, (H - height) / 2 + dy, width, height)
      }
    }
    function refresh() {
      if (!request) request = requestAnimationFrame(update)
    }
    function shift(x: number, y: number) {
      if (panorama) {
        const sense = (Math.PI * view.fov) / 180 / Math.max(1, Math.min(el.clientWidth, el.clientHeight))
        view.yaw -= x * sense
        view.pitch = clamp(view.pitch + y * sense, -Math.PI / 2, Math.PI / 2)
        preview = true
        window.clearTimeout(timer)
        timer = window.setTimeout(() => {
          preview = false
          refresh()
        }, 185)
      } else {
        dx += x * (el.width / el.clientWidth)
        dy += y * (el.height / el.clientHeight)
      }
      refresh()
    }
    function magnify(factor: number) {
      if (panorama) view.fov = clamp(view.fov / factor, 26, 107)
      else zoom = clamp(zoom * factor, 1, 6)
      shift(0, 0)
    }
    const actions = (buttons.current = (key: "home" | "in" | "out") => {
      if (key === "home") {
        view = level()
        zoom = 1
        dx = dy = 0
        refresh()
      } else magnify(key === "in" ? 1.26 : 1 / 1.26)
    })
    const span = () => {
      const [a, b] = contacts.values()
      return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0
    }
    el.addEventListener(
      "pointerdown",
      (e) => {
        if (e.button !== 0) return
        el.setPointerCapture(e.pointerId)
        contacts.set(e.pointerId, { x: e.clientX, y: e.clientY })
        el.focus({ preventScroll: true })
      },
      { signal },
    )
    el.addEventListener(
      "pointermove",
      (e) => {
        const pt = contacts.get(e.pointerId)
        if (!pt) return
        const old = span()
        contacts.set(e.pointerId, { x: e.clientX, y: e.clientY })
        if (old > 0) magnify(span() / old)
        else shift(e.clientX - pt.x, e.clientY - pt.y)
      },
      { signal },
    )
    el.addEventListener("lostpointercapture", (e) => contacts.delete(e.pointerId), { signal })
    el.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault()
        magnify(Math.exp(-clamp(e.deltaY, -200, 200) * 0.002))
      },
      { passive: false, signal },
    )
    el.addEventListener("dblclick", () => actions("home"), { signal })
    window.addEventListener(
      "keydown",
      (e) => {
        if (e.ctrlKey || e.altKey || e.metaKey) return
        if (e.key === "ArrowLeft") shift(38, 0)
        else if (e.key === "ArrowRight") shift(-38, 0)
        else if (e.key === "ArrowUp") shift(0, 38)
        else if (e.key === "ArrowDown") shift(0, -38)
        else if (e.key === "+" || e.key === "=") actions("in")
        else if (e.key === "-") actions("out")
        else if (e.key === "0") actions("home")
        else return
        e.preventDefault()
      },
      { signal },
    )
    const observer = new ResizeObserver(refresh)
    observer.observe(holder)
    el.focus({ preventScroll: true })
    input.src = url
    void input
      .decode()
      .then(() => {
        if (disabled) return
        const temp = document.createElement("canvas")
        temp.width = input.naturalWidth
        temp.height = input.naturalHeight
        const ctx = temp.getContext("2d")!
        ctx.drawImage(input, 0, 0)
        src = ctx.getImageData(0, 0, temp.width, temp.height)
        temp.width = temp.height = 1
        setNotice("")
        refresh()
      })
      .catch(() => {
        if (!disabled) setNotice("This room photo could not be opened.")
      })
    return () => {
      disabled = true
      input.removeAttribute("src")
      controller.abort()
      observer.disconnect()
      window.clearTimeout(timer)
      cancelAnimationFrame(request)
    }
  }, [url, panorama])
  return (
    <section className="tourPhoto" aria-label={name + " interior photo"} ref={box}>
      <canvas
        ref={canvas}
        tabIndex={0}
        aria-label={
          panorama
            ? "360 degree interior. Drag or use the arrow keys to look around."
            : "Room photograph. Zoom and drag to inspect."
        }
      />
      {notice && (
        <div className="tourMessage" role="status">
          {notice === "Loading photo" && <Spin />}
          {notice}
        </div>
      )}
      <div className="tourBar tourPhotoHeader">
        <button onClick={back}>
          <ArrowLeft />
          Back to walk
        </button>
        <i />
        <strong>{name}</strong>
        <span>
          {panorama ? (
            <>
              <Scan />
              360°
            </>
          ) : (
            <>
              <ImageIcon />
              Photo
            </>
          )}
        </span>
      </div>
      <div className="tourBar tourPhotoTools">
        <span>{panorama ? "Drag to look around" : "Zoom to inspect"}</span>
        <button onClick={() => buttons.current("out")} aria-label="Zoom out">
          <Minus />
        </button>
        <button onClick={() => buttons.current("in")} aria-label="Zoom in">
          <Plus />
        </button>
        <button onClick={() => buttons.current("home")} aria-label="Reset photo">
          <RotateCcw />
        </button>
      </div>
    </section>
  )
}
