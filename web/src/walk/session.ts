import * as T from "three"
import type { Twin } from "../types"
import type { Plan } from "./plan"
import { idle } from "./motion"
import { controls } from "./controls"
import { Raster } from "./raster"
import { WalkScene, type Settings, type Navigation } from "./scene"

type Options = {
  canvas: HTMLCanvasElement
  stick: HTMLElement
  twin: Twin
  plan: Plan
  source: () => T.Group | null
  initial: Settings
  flipCamera: () => void
  report: (location: Navigation) => void
  ready: (software: boolean) => void
  failure: (err: unknown) => void
  tip: (message: string) => void
}

export type Session = ReturnType<typeof session>

export function session(o: Options) {
  const { canvas, stick } = o
  let dirty = true
  const invalidate = () => {
    dirty = true
  }
  const context = canvas.getContext("webgl2", {
    antialias: true,
    alpha: false,
    powerPreference: "high-performance",
  })
  const gpu = context ? new T.WebGLRenderer({ canvas, context, antialias: true, alpha: false }) : null
  const raster = gpu ? null : new Raster(canvas)
  const world = new WalkScene(o.twin, o.plan, o.source, invalidate, undefined, !!gpu)
  let paused = false,
    settings = o.initial,
    vertical = 0,
    dead = false,
    first = true
  let width = 0,
    height = 0,
    loop = 0,
    last = 0,
    reportTime = 0,
    downsized = false
  let snapshot: Navigation | null = null
  const controller = new AbortController()
  const { signal } = controller
  document.addEventListener(
    "visibilitychange",
    () => {
      last = 0
    },
    { signal },
  )
  const input = controls(
    canvas,
    stick,
    () => world.body,
    o.flipCamera,
    () => paused || dead,
  )
  function resize() {
    width = canvas.clientWidth
    height = canvas.clientHeight
    if (!width || !height) return
    if (gpu) {
      gpu.setPixelRatio(Math.min(2, window.devicePixelRatio || 1, 2140 / Math.max(width, height)))
      gpu.setSize(width, height, false)
    }
    world.resize(width, height)
  }
  const observer = new ResizeObserver(resize)
  observer.observe(canvas)
  resize()
  function render(moving: boolean) {
    if (gpu) gpu.render(world.scene, world.camera)
    if (raster) {
      const ratio = Math.min(1, (moving ? 482 : 1190) / Math.max(width, height))
      raster.size(width * ratio, height * ratio)
      raster.render(world.scene, world.camera)
    }
    downsized = !!raster && moving
  }
  function fail(err: unknown) {
    if (dead) return
    dead = true
    input.clear()
    cancelAnimationFrame(loop)
    o.failure(err)
  }
  canvas.addEventListener(
    "webglcontextlost",
    (e) => {
      e.preventDefault()
      fail(new Error("Graphics were interrupted. Close and reopen the walk to resume."))
    },
    { signal },
  )
  canvas.addEventListener(
    "dblclick",
    (e) => {
      if (paused || dead || settings.realm !== "rooms") return
      const bounds = canvas.getBoundingClientRect()
      if (
        !world.direct(
          (2 * (e.clientX - bounds.left)) / bounds.width - 1,
          1 - (2 * (e.clientY - bounds.top)) / bounds.height,
        )
      ) {
        o.tip("Choose a clear spot on the floor or select a room on the map.")
      }
    },
    { signal },
  )
  function tick(time: number) {
    if (dead) return
    loop = requestAnimationFrame(tick)
    const dt = last ? Math.max(0.001, (time - last) / 1000) : 1 / 60
    last = time
    if (!width || !height || document.hidden || (paused && !dirty)) return
    const command = paused ? idle() : input.read()
    if (!paused && vertical) command.rise = vertical
    const looking = !paused && input.looking()
    const driving = !!(
      looking ||
      command.forward ||
      command.side ||
      command.turn ||
      command.look ||
      command.rise
    )
    if (!driving && !world.active && !dirty && !downsized) return
    try {
      const reportNow = dirty
      dirty = false
      const nav = world.advance(settings, command, paused ? 0 : dt, looking)
      const moving = !paused && (driving || nav.guided || world.body.pace > 0.04)
      render(moving)
      if (first) {
        first = false
        o.ready(!!raster)
      }
      if (
        reportNow ||
        nav.blocked ||
        time - reportTime >= 83 ||
        nav.id !== snapshot?.id ||
        nav.eye !== snapshot?.eye ||
        nav.guided !== snapshot?.guided ||
        !world.active
      ) {
        reportTime = time
        snapshot = nav
        o.report(nav)
      }
    } catch (err) {
      fail(err)
    }
  }
  loop = requestAnimationFrame(tick)
  return {
    world,
    set(next: Settings, suspend: boolean) {
      if (paused !== suspend || settings.realm !== next.realm) {
        input.clear()
        vertical = 0
        last = 0
      }
      paused = suspend
      settings = next
      invalidate()
    },
    lift: (axis: number) => {
      vertical = axis
      invalidate()
    },
    capture: () =>
      new Promise<Blob>((resolve, reject) => {
        render(false)
        canvas.toBlob(
          (blob) => (blob ? resolve(blob) : reject(new Error("Could not capture this view."))),
          "image/png",
        )
      }),
    dispose() {
      dead = true
      cancelAnimationFrame(loop)
      observer.disconnect()
      controller.abort()
      input.dispose()
      world.dispose()
      gpu?.dispose()
      raster?.dispose()
    },
  }
}
