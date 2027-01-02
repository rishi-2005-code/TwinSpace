import { campusFor, campusNote } from "./campuses"
import type { Twin } from "./types"
export function metadata(p: Twin) {
  const campus = campusFor(p)
  return {
    format: "TwinSpace/2",
    name: p.name,
    category: p.category,
    created: p.created || null,
    source: campus
      ? "Illustrative campus from public references"
      : p.sample
        ? "Authored sample"
        : p.result?.mode === "multi"
          ? "Multi-view reconstruction"
          : "Single-view depth estimate",
    units: p.studio.scale ? "metres" : "relative",
    metresPerModelUnit: p.studio.scale,
    axes: "Y up. All annotation anchors, bounds and camera positions are in original model units.",
    ...(campus
      ? {
          publicReferences: campus.references.map(([title, url]) => ({ title, url })),
          location: campus.location,
        }
      : {}),
    accuracy: campus
      ? campusNote
      : "Estimates for visualization. Check on site before using dimensions.",
    // Ordinary model handoff excludes inline interior images. Private backups
    // go through the separate validated archive writer.
    studio: {
      ...p.studio,
      rooms: p.studio.rooms?.map(({ jpeg, ...room }) => ({ ...room, hasLocalPhoto: !!jpeg })),
    },
    photos: p.photos,
    result: p.result,
  }
}
