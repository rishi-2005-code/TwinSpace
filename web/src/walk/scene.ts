import * as T from "three"
import type { Pose, Twin } from "../types"
import type { Stop } from "../campuses"
import { visit } from "./campus"
import { Parts } from "./pieces"
import { cameraRig } from "./camera"
import { character, type Uniform } from "./character"
import { carpetShadow } from "./surfaces"
import { interiors } from "./interiors"
import { scan } from "./scan"
import { arrival, currentRoom, start, type Plan, type Position } from "./plan"
import { slide, step, spawn, type Body, type Input, type Move } from "./motion"
import type { CameraMode } from "./controls"
import { guide, pathTo } from "./route"

export type Realm = "rooms" | "scan"
export type Settings = {
  realm: Realm
  camera: CameraMode
  uniform: Uniform
  free: boolean
  steady: boolean
  jog: boolean
}
export type Navigation = {
  x: number
  y: number
  z: number
  yaw: number
  id: string | null
  guided: boolean
  blocked: boolean
  eye: boolean
}
export type Location =
  { room: string | null } | { pose: Pose } | { outside: true } | { stop: Stop; approach?: boolean }

type Actor = ReturnType<typeof character>
type Rooms = ReturnType<typeof interiors>
type Survey = ReturnType<typeof scan>

export class WalkScene {
  readonly camera = new T.PerspectiveCamera(64, 1, 0.04, 500)
  readonly scene = new T.Scene()
  private rooms?: Rooms
  private survey?: Survey
  private interior = new T.Group()
  private exterior = new T.Group()
  private actors = new Map<Uniform, Actor>()
  private cameraFrame = cameraRig(this.camera)
  private positions: Record<Realm, Body> = { rooms: spawn(start), scan: spawn(start) }
  private mode: Realm = "rooms"
  private snap = true
  private journey?: ReturnType<typeof guide>
  private settling = 0
  private surface = new T.Color("#ccdce6")
  private warm = new T.Color("#f3ede0")
  private mist = new T.FogExp2(0xccdce6, 0.01)
  constructor(
    private twin: Twin,
    private plan: Plan,
    private source: () => T.Group | null,
    private dirty: () => void,
    private parts = new Parts(),
    private batch = true,
  ) {
    const hemi = new T.HemisphereLight(0xfffbf5, 0xada4a0, 2.23)
    const key = new T.DirectionalLight(0xfff5e3, 1.68)
    key.position.set(-4.8, 7.9, 4.2)
    this.scene.add(this.interior, this.exterior, hemi, key, new T.AmbientLight(0xf4f7ff, 0.48))
  }
  get body() {
    return this.positions[this.mode]
  }
  get realm() {
    return this.mode
  }
  get active() {
    return !!this.journey || this.settling > 0 || this.snap
  }
  private enter(mode: Realm) {
    if (mode === "rooms" && !this.rooms) {
      this.rooms = interiors(this.parts, this.interior, this.plan, this.twin, this.dirty, (g) => {
        if (this.batch) this.parts.batch(g)
      })
    }
    if (mode === "scan" && !this.survey) {
      const source = this.source()
      if (!source) throw new Error("The model is still loading. Try the scan again in a moment.")
      this.survey = scan(this.parts, this.exterior, source, this.twin)
      const m = this.survey.measure
      this.positions.scan = { ...m.outside }
      this.mist.density = 0.55 / m.limit
    }
    const indoor = mode === "rooms"
    this.interior.visible = indoor
    this.exterior.visible = !indoor
    this.scene.background = indoor ? this.warm : this.surface
    this.scene.fog = indoor ? null : this.mist
    if (this.mode !== mode) {
      this.cancel()
      this.mode = mode
      this.camera.far = indoor ? 500 : Math.max(300, this.survey!.measure.limit * 5)
      this.camera.updateProjectionMatrix()
      this.snap = true
    }
  }

  resize(width: number, height: number) {
    this.camera.aspect = width / height
    this.camera.fov = width < height ? 74 : 64
    this.camera.updateProjectionMatrix()
    this.dirty()
  }
  cancel() {
    this.journey = undefined
    this.body.vx = this.body.vz = this.body.pace = 0
    this.dirty()
  }
  jump(target: Location) {
    this.cancel()
    if ("room" in target) {
      this.enter("rooms")
      const s = this.plan.suites.find((s) => s.room.id === target.room)
      this.positions.rooms = spawn(s ? arrival(s) : start)
    } else {
      this.enter("scan")
      const m = this.survey!.measure
      this.positions.scan =
        "stop" in target
          ? visit(this.twin, target.stop, target.approach)
          : "pose" in target
            ? m.location(target.pose)
            : { ...m.outside, vx: 0, vz: 0, pace: 0 }
    }
    this.snap = true
    this.dirty()
  }
  walkCampus(stop: Stop) {
    this.enter("scan")
    const { path, destination } = this.survey!.route(this.body, stop)
    if (!path.length) return false
    this.journey = guide(path, destination.yaw, destination.pitch)
    this.dirty()
    return true
  }
  route(id: string | null) {
    this.enter("rooms")
    const suite = this.plan.suites.find((s) => s.room.id === id)
    const dest = suite ? arrival(suite) : start
    return this.guideTo(dest, dest.yaw)
  }
  private guideTo(pos: Position, yaw?: number) {
    const path = pathTo(this.plan, this.rooms!.obstacles, this.body, pos)
    if (!path.length) return false
    this.journey = guide(path, yaw)
    this.dirty()
    return true
  }
  direct(x: number, y: number) {
    if (this.mode !== "rooms" || !this.rooms) return false
    const ray = new T.Raycaster()
    ray.setFromCamera(new T.Vector2(x, y), this.camera)
    const pos = new T.Vector3()
    if (!ray.ray.intersectPlane(new T.Plane(new T.Vector3(0, 1, 0), 0), pos)) return false
    return this.guideTo(pos)
  }
  private avatar(uniform: Uniform) {
    let actor = this.actors.get(uniform)
    if (!actor) {
      actor = character(this.parts, this.scene, uniform)
      carpetShadow(this.parts, actor.root, 0, 0, 1.17, 0.87, 0.021)
      this.actors.set(uniform, actor)
      this.snap = true
    }
    for (const other of this.actors.values()) other.root.visible = other === actor
    return actor
  }
  advance(settings: Settings, manual: Input, elapsed: number, looking: boolean) {
    this.enter(settings.realm)
    // A long software-rendered frame still represents walking time. Re-evaluate
    // a route on each short step so the visitor can't skip a turn or a door.
    const duration = Math.max(0, Math.min(0.3, elapsed))
    const steps = Math.max(1, Math.ceil(duration / 0.05))
    const dt = duration / steps
    let state = this.update(settings, manual, dt, looking)
    for (let i = 1; i < steps && !state.blocked; i++) state = this.update(settings, manual, dt, looking)
    return state
  }
  private update(settings: Settings, manual: Input, dt: number, looking: boolean) {
    const body = this.body
    const indoor = this.mode === "rooms"
    const free = !indoor && settings.free
    const solids = indoor ? this.rooms!.obstacles : null
    const move: Move = solids ? (p, d) => slide(p, d, solids) : this.survey!.move(free)
    const driving = !!(
      manual.forward ||
      manual.side ||
      manual.turn ||
      manual.look ||
      manual.rise ||
      looking
    )
    if (driving && this.journey) this.cancel()
    let input = { ...manual, jog: manual.jog || settings.jog },
      blocked = false
    if (this.journey) {
      const f = this.journey(body, dt, input.jog)
      if (f.blocked || f.done) {
        this.cancel()
        blocked = f.blocked
      } else input = f.input
    }
    if (driving || this.journey || this.settling > 0 || this.snap) step(body, input, dt, move)
    if (indoor) this.rooms!.update(body)
    const actor = this.avatar(settings.uniform)
    const frame = this.cameraFrame(
      body,
      settings.camera,
      dt,
      this.snap,
      solids,
      indoor || free ? null : (this.survey?.hit ?? null),
      !settings.steady,
    )
    actor.root.visible = frame.showBody
    if (this.snap) actor.root.rotation.y = body.yaw
    actor.pose(body, dt)
    this.snap = false
    this.settling = driving || this.journey || frame.moving ? 0.51 : Math.max(0, this.settling - dt)
    const state: Navigation = {
      x: body.x,
      y: body.y,
      z: body.z,
      yaw: body.yaw,
      id: indoor ? (currentRoom(this.plan, body)?.room.id ?? null) : null,
      guided: !!this.journey,
      blocked,
      eye: !frame.showBody,
    }
    return state
  }
  dispose() {
    this.rooms?.dispose()
    this.survey?.dispose()
    this.scene.clear()
    this.actors.clear()
    this.parts.dispose()
  }
}
