import { idle, clamp, type Body } from "./motion"
export type CameraMode = "first" | "third"
export function controls(
  canvas: HTMLCanvasElement,
  joystick: HTMLElement,
  getBody: () => Body,
  changeCamera: () => void,
  paused: () => boolean,
) {
  const keys = new Set<string>(),
    controller = new AbortController()
  const { signal } = controller
  const stick = idle()
  let thumb = -1
  let pointer: { id: number; x: number; y: number } | undefined
  let lastDrag = 0
  function clear() {
    keys.clear()
    thumb = -1
    pointer = undefined
    stick.forward = stick.side = 0
    stick.jog = false
    joystick.style.setProperty("--x", "0px")
    joystick.style.setProperty("--y", "0px")
    const body = getBody()
    body.vx = body.vz = body.pace = 0
  }
  const enabled = new Set([
    "KeyW",
    "KeyA",
    "KeyS",
    "KeyD",
    "KeyQ",
    "KeyE",
    "KeyC",
    "ArrowLeft",
    "ArrowRight",
    "ArrowUp",
    "ArrowDown",
    "ShiftLeft",
    "ShiftRight",
  ])
  window.addEventListener(
    "keydown",
    (e) => {
      if (
        paused() ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        !enabled.has(e.code) ||
        (e.target as HTMLElement).closest?.("input,select,textarea,[contenteditable]")
      )
        return
      e.preventDefault()
      if (e.code === "KeyC" && !e.repeat) changeCamera()
      keys.add(e.code)
    },
    { signal },
  )
  window.addEventListener("keyup", (e) => keys.delete(e.code), { signal })
  window.addEventListener("blur", clear, { signal })
  document.addEventListener("visibilitychange", clear, { signal })
  joystick.addEventListener(
    "pointerdown",
    (e) => {
      if (thumb !== -1 || paused()) return
      thumb = e.pointerId
      joystick.setPointerCapture(thumb)
      moveStick(e)
    },
    { signal },
  )
  function moveStick(e: PointerEvent) {
    if (thumb !== e.pointerId) return
    const box = joystick.getBoundingClientRect()
    const x = e.clientX - box.left - box.width / 2,
      y = e.clientY - box.top - box.height / 2
    const length = Math.hypot(x, y)
    const reach = box.width * 0.32
    const distance = clamp((length - 4) / (reach - 4), 0, 1)
    stick.side = (x / Math.max(1, length)) * distance
    stick.forward = (-y / Math.max(1, length)) * distance
    stick.jog = length > reach * 1.39
    joystick.style.setProperty("--x", stick.side * reach + "px")
    joystick.style.setProperty("--y", -stick.forward * reach + "px")
  }
  joystick.addEventListener("pointermove", moveStick, { signal })
  joystick.addEventListener(
    "lostpointercapture",
    (e) => {
      if (e.pointerId === thumb) {
        thumb = -1
        stick.forward = stick.side = 0
        stick.jog = false
        joystick.style.setProperty("--x", "0px")
        joystick.style.setProperty("--y", "0px")
      }
    },
    { signal },
  )
  canvas.addEventListener(
    "pointerdown",
    (e) => {
      if (pointer || paused() || e.button !== 0) return
      pointer = { id: e.pointerId, x: e.clientX, y: e.clientY }
      canvas.setPointerCapture(pointer.id)
    },
    { signal },
  )
  canvas.addEventListener(
    "pointermove",
    (e) => {
      if (!pointer || pointer.id !== e.pointerId || paused()) return
      const dx = e.clientX - pointer.x,
        dy = e.clientY - pointer.y
      const sensitivity = e.pointerType === "touch" ? 0.005 : 0.0038
      const body = getBody()
      body.yaw -= dx * sensitivity
      body.pitch = clamp(body.pitch - dy * sensitivity, -1.42, 1.38)
      pointer.x = e.clientX
      pointer.y = e.clientY
      lastDrag = performance.now()
    },
    { signal },
  )
  canvas.addEventListener(
    "lostpointercapture",
    (e) => {
      if (pointer?.id === e.pointerId) pointer = undefined
    },
    { signal },
  )
  const down = (key: string) => Number(keys.has(key))
  return {
    clear,
    read: () => ({
      forward: down("KeyW") - down("KeyS") + stick.forward,
      side: down("KeyD") - down("KeyA") + stick.side,
      turn: down("ArrowLeft") - down("ArrowRight"),
      look: down("ArrowUp") - down("ArrowDown"),
      rise: down("KeyE") - down("KeyQ"),
      jog: keys.has("ShiftLeft") || keys.has("ShiftRight") || stick.jog,
    }),
    looking: () => performance.now() - lastDrag < 100,
    dispose: () => controller.abort(),
  }
}
