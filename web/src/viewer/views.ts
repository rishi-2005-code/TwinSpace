import type { Orbit } from "../types"

// Keep the full saved vertical and horizontal field when the viewport gets narrower.
export function fittedFov(camera: Pick<Orbit, "fov" | "aspect">, aspect: number) {
  const slope = Math.tan((camera.fov * Math.PI) / 360) * Math.max(1, camera.aspect / aspect)
  return Math.min(179, (Math.atan(slope) * 360) / Math.PI)
}

import type { SavedView, Studio } from "../types"
import { savedView } from "../backup/schema"

export type ViewOp =
  | { action: "create" | "replace"; view: SavedView }
  | { action: "remove"; id: string }
  | { action: "move"; id: string; delta: 1 | -1 }
  | { action: "rename"; id: string; name: string }

export function changeViews(studio: Studio, operation: ViewOp) {
  const views = [...(studio.views ?? [])]
  const id = "view" in operation ? operation.view.id : operation.id
  const i = views.findIndex((v) => v.id === id)
  if (operation.action !== "create" && i < 0) throw new Error("This view no longer exists.")
  function valid(view: SavedView) {
    if (!view.name.trim() || view.name.length > 80)
      throw new Error("Use a view name of 1 to 80 characters.")
    if (views.some((v) => v.id !== id && v.name.toLowerCase() === view.name.trim().toLowerCase()))
      throw new Error("Choose another view name.")
    return savedView(view)
  }
  switch (operation.action) {
    case "create":
      if (i >= 0) throw new Error("This view is already saved.")
      if (views.length >= 24) throw new Error("A twin holds up to 24 views.")
      views.push(valid(operation.view))
      break
    case "replace":
      views[i] = valid(operation.view)
      break
    case "rename":
      views[i] = valid({ ...views[i], name: operation.name })
      break
    case "remove":
      views.splice(i, 1)
      break
    case "move": {
      const j = i + operation.delta
      if (j < 0 || j >= views.length) return studio
      ;[views[i], views[j]] = [views[j], views[i]]
    }
  }
  return { ...studio, views }
}
