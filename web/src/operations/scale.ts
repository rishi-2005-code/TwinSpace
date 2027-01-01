import { distance, type Measurement, type Studio } from "../types"

export function referenceLength(value: string, unit: Studio["unit"]) {
  const length = Number(value) * (unit === "ft" ? 0.3048 : 1)
  if (!(length > 0 && length <= 1e9)) throw new Error("Enter a positive, finite site length.")
  return length
}
export const toDisplay = (metres: number, unit: Studio["unit"]) => metres / (unit === "ft" ? 0.3048 : 1)
export const prettyLength = (metres: number, unit: Studio["unit"]) =>
  Number(toDisplay(metres, unit).toPrecision(5)) + " " + unit
export function comparison(m: Measurement, scale: number) {
  if (!m.referenceMetres) return null
  const expected = m.referenceMetres,
    estimated = distance(m.a, m.b) * scale
  return {
    estimated,
    expected,
    difference: estimated - expected,
    percent: (100 * (estimated - expected)) / expected,
  }
}

// Least squares through the origin, in metres. Each pair is a picked length
// in model space and a separately measured length recorded at the site.
// This adjusts one global scale. It cannot fix local reconstruction errors.
export function scaleCheck(studio: Studio) {
  const refs = studio.marks.filter(
    (m): m is Measurement & { referenceMetres: number } => m.kind === "distance" && !!m.referenceMetres,
  )
  let cross = 0,
    square = 0
  for (const m of refs) {
    const length = distance(m.a, m.b)
    cross += length * m.referenceMetres
    square += length ** 2
  }
  const fit = cross / square
  const score = (factor: number) =>
    Math.sqrt(refs.reduce((sum, m) => sum + comparison(m, factor)!.difference ** 2, 0) / refs.length)
  return {
    refs,
    fit: fit > 0 && fit <= 1e7 ? fit : null,
    rmse: refs.length && studio.scale ? score(studio.scale) : null,
    fitRmse: refs.length && fit > 0 && fit <= 1e7 ? score(fit) : null,
  }
}
