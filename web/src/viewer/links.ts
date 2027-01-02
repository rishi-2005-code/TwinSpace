import { campuses, type Campus, type Stop } from "../campuses"

export type CampusVisit = { stop: Stop; inside: boolean }
type Destination = { project: string; view: string; visit?: CampusVisit }

// Links identify existing workspace projects or public sample stops.
// No scene data, account details or authorization travels in the link.
export function destination(hash: string): Destination {
  const normal = /^#([A-Za-z0-9_-]{1,64})(?:\/view\/([A-Za-z0-9_-]{1,64}))?$/.exec(hash)
  if (normal) return { project: normal[1], view: normal[2] ?? "" }
  const tour = /^#([a-z-]+)\/(walk|room)(?:\/([a-z-]+))?$/.exec(hash)
  const campus = campuses.find((c) => c.id === tour?.[1])
  if (!campus || !tour) return { project: "", view: "" }
  const inside = tour[2] === "room"
  const stop = tour[3] ? campus.stops.find((s) => s.key === tour[3]) : campus.stops[0]
  if (!stop || (inside && (!tour[3] || !stop.room))) return { project: campus.id, view: "" }
  return { project: campus.id, view: "", visit: { stop, inside } }
}

function publicURL(page: string, fragment: string) {
  const url = new URL(page)
  if (!/^https?:$/.test(url.protocol)) throw new Error("Open TwinSpace over HTTPS to copy a link.")
  url.search = ""
  url.username = ""
  url.password = ""
  url.hash = fragment
  return url.href
}

export function bookmark(page: string, project: string, view: string) {
  const fragment = "#" + project + "/view/" + view
  if (destination(fragment).view !== view || !view) throw new Error("Invalid saved view.")
  return publicURL(page, fragment)
}

export function campusLink(page: string, campus: Campus, stop: Stop, inside = false) {
  const fragment = "#" + campus.id + (inside ? "/room/" : "/walk/") + stop.key
  const visit = destination(fragment).visit
  if (!visit || visit.stop.key !== stop.key || visit.inside !== inside)
    throw new Error("Choose a campus destination.")
  return publicURL(page, fragment)
}
