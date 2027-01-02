import * as T from "three"
import { campusFor } from "../campuses"
import type { Twin } from "../types"
import type { Parts } from "./pieces"
import { aperture, type Plan, type Position, type Suite } from "./plan"
import { clamp } from "./motion"
import { gallery, ceiling as h, oak, stone, trim } from "./gallery"
import { fixture, glazing, luminous, sunPatch } from "./daylight"
import { painted, panel, sign, floor, plaster } from "./surfaces"
import { teachingWall } from "./teaching"
import { roomPhoto } from "./images"
import { furniture, furnish } from "./furnish"

const clearance = 2.54
function entrance(p: Parts, root: T.Group, s: Suite) {
  const g = p.group(root, s.door.x, 0, s.z)
  g.rotation.y = (s.sign * Math.PI) / 2
  const w = aperture / 2
  p.box(g, 0, (h + clearance) / 2, 0, aperture, h - clearance, 0.18, plaster(p, stone))
  p.box(g, 0, clearance, 0, aperture + 0.22, 0.122, 0.34, trim)
  p.box(g, 0, clearance - 0.06, 0, aperture, 0.023, 0.128, luminous(p))
  p.box(g, 0, 0.005, 0, aperture, 0.01, 0.25, "#927252")
  const doors = [-1, 1].map((direction) => {
    p.box(g, direction * (w + 0.029), clearance / 2, 0, 0.107, clearance, 0.289, trim)
    p.box(g, direction * (w + 0.057), clearance / 2, 0.148, 0.019, clearance, 0.009, "#bd9668")
    const leaf = p.group(g)
    p.box(leaf, 0, clearance / 2, 0, w, clearance, 0.064, oak(p))
    p.box(leaf, -direction * (w / 2 - 0.033), clearance / 2, 0, 0.066, clearance, 0.072, trim)
    for (const facing of [-1, 1]) {
      p.box(leaf, -direction * 0.278, 1.16, facing * 0.051, 0.028, 0.672, 0.036, "#d4bf9e")
      for (const y of [0.19, 2.32]) p.box(leaf, 0, y, facing * 0.036, w - 0.012, 0.017, 0.007, trim)
    }
    return { leaf, direction }
  })
  const plaque = painted(p, "number-" + s.index, 512, 262, (c, W, H) => {
    c.fillStyle = "#26393d"
    c.fillRect(0, 0, W, H)
    c.fillStyle = "#ecc28b"
    c.font = "600 100px sans-serif"
    c.fillText(String(s.index + 1).padStart(2, "0"), 36, 121)
    c.fillRect(36, 146, 440, 3)
    c.font = "500 50px sans-serif"
    c.fillStyle = "#fff7e8"
    c.fillText(s.room.name, 36, 214, 440)
  })
  const x = w + 0.694
  p.box(g, x, 1.58, 0.11, 0.913, 0.474, 0.056, trim)
  panel(p, g, x, 1.58, 0.143, 0.885, 0.45, plaque)
  panel(p, g, 0, 2.95, -0.104, 1.73, 0.432, sign(p, "Gallery", "#eee7d7", "#364847"), Math.PI)
  return (distance: number) => {
    // Both leaves retract fully into the wall before the camera reaches it.
    const t = clamp((5 - distance) / 2, 0, 1)
    for (const { leaf, direction } of doors)
      leaf.position.x = direction * w * (0.5 + t * t * (3 - 2 * t))
  }
}

function wallPicture(
  p: Parts,
  g: T.Group,
  s: Suite,
  url: string,
  onReady: () => void,
  signal: AbortSignal,
) {
  const image = new Image()
  image.decoding = "async"
  image.src = url
  const cancel = () => image.removeAttribute("src")
  signal.addEventListener("abort", cancel, { once: true })
  void image
    .decode()
    .then(() => {
      if (signal.aborted) return
      const width = image.naturalWidth,
        height = image.naturalHeight,
        factor = Math.min(1, 1440 / width, 1024 / height)
      const material = painted(
        p,
        "reference-" + s.index,
        Math.round(factor * width),
        Math.round(factor * height),
        (ctx, w, h) => ctx.drawImage(image, 0, 0, w, h),
      )
      const w = Math.min(s.room.width - 0.94, (2.64 * width) / height),
        heightOnWall = (w * height) / width
      p.box(g, 0, 0, 0, w + 0.119, heightOnWall + 0.119, 0.082, trim)
      panel(p, g, 0, 0, 0.044, w, heightOnWall, material)
      panel(
        p,
        g,
        0,
        -(heightOnWall / 2 + 0.162),
        0.048,
        0.71,
        0.17,
        sign(p, s.room.panorama ? "360° PHOTO" : "PHOTO"),
      )
      onReady()
    })
    .catch(() => {
      if (signal.aborted) return
      panel(p, g, 0, 0, 0, 2.44, 0.61, sign(p, "Photo unavailable"))
      onReady()
    })
    .finally(() => signal.removeEventListener("abort", cancel))
}

// Construct detailed suites as their doors come into view. Even a full 24-room
// layout uses only nearby furnishings for draw calls. Collisions are always live.
export function interiors(
  p: Parts,
  root: T.Group,
  plan: Plan,
  twin: Twin,
  redraw: () => void,
  optimize: (g: T.Group) => void = () => {},
) {
  const abort = new AbortController()
  const campus = campusFor(twin)
  const foyer = p.group(root)
  const obstacles = [...plan.walls, ...gallery(p, foyer, plan, twin.name)]
  optimize(foyer)
  const runs = plan.suites.map((s) => {
    const open = entrance(p, root, s)
    const pieces = furniture(s)
    obstacles.push(...pieces.map((item) => item.bounds))
    const { width, depth, use } = s.room
    let suite: T.Group | undefined
    const construct = () => {
      const g = p.group(root, s.x, 0, s.z)
      g.rotation.y = (s.sign * Math.PI) / 2
      const factory = ["Workshop", "Storage", "EV lab", "Energy lab"].includes(use)
      const office = ["Office", "Control room", "Computer lab", "Auditorium", "Library"].includes(use)
      const kind = factory
        ? "concrete"
        : office
          ? "carpet"
          : use === "Gallery" || use === "Classroom"
            ? "stone"
            : "oak"
      floor(p, g, 0, 0, width, depth, kind)
      p.box(g, 0, h + 0.05, 0, width, 0.1, depth, "#f6f1e5")
      const accent =
        use === "Auditorium"
          ? "#543536"
          : office
            ? "#819b9a"
            : factory
              ? "#829091"
              : use === "Bedroom"
                ? "#93a391"
                : "#c49e7d"
      p.box(g, 0, h * 0.5, -depth / 2 + 0.1, width - 0.156, h - 0.236, 0.024, plaster(p, accent))
      const photo = roomPhoto(twin, s.room)
      const back = p.group(g, 0, 1.74, -depth / 2 + 0.162)
      if (photo) wallPicture(p, back, s, photo, redraw, abort.signal)
      else if (use === "Auditorium" || use === "Classroom") {
        teachingWall(p, back, width, s.room.name, use === "Auditorium")
      } else {
        const stop = campus?.stops.find((stop) => stop.key === s.room.id)
        const outlook =
          campus && stop?.room && !["Classroom", "Auditorium"].includes(stop.room.use)
            ? {
                url: "/samples/" + campus.id + "/window-" + stop.key + ".webp",
                redraw,
                signal: abort.signal,
              }
            : undefined
        glazing(p, back, Math.min(width * 0.71, 6.8), 2.32, outlook)
        sunPatch(p, g, width, depth)
      }
      const n = Math.ceil(depth / 4)
      for (let k = 0; k < n; k++) {
        const z = depth * ((k + 0.5) / n - 0.5)
        if (width > 7.8)
          for (const side of [-1, 1]) fixture(p, g, side * width * 0.24, h, z, 2.36, factory)
        else fixture(p, g, 0, h, z, 1.94, !office)
      }
      for (const side of [-1, 1]) {
        p.box(g, side * (width / 2 - 0.21), h - 0.098, 0, 0.139, 0.083, depth - 0.15, "#877b6c")
        p.box(g, side * (width / 2 - 0.207), h - 0.145, 0, 0.069, 0.019, depth - 0.18, luminous(p))
      }
      furnish(p, g, s, pieces)
      optimize(g)
      return g
    }
    return (pos: Position) => {
      const distance = Math.hypot(pos.x - s.door.x, pos.z - s.z)
      open(distance)
      const here = (s.door.x - pos.x) * s.sign > 0 && Math.abs(pos.z - s.z) < width / 2 + 0.3
      const visible = here || distance < 5.35
      if (visible && !suite) suite = construct()
      if (suite) suite.visible = visible
    }
  })
  return {
    obstacles,
    update: (pos: Position) => {
      for (const run of runs) run(pos)
    },
    dispose: () => abort.abort(),
  }
}
