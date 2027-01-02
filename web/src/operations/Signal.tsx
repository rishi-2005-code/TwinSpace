import type { Pin, Sensors } from "../types"
import { condition } from "./records"

export function Signal({ pin, sensors }: { pin: Pin; sensors: Sensors }) {
  const data = sensors[pin.id]?.history.slice(-32) ?? []
  const status = condition(pin, sensors)
  const range = data.map((r) => r.value)
  const min = Math.min(...range),
    max = Math.max(...range)
  return (
    <div className={"signal " + (status.alarm || status.stale ? "alert" : "")}>
      {data.length > 1 ? (
        <svg viewBox="0 0 124 36" role="img" aria-label={"Readings from " + min + " to " + max}>
          <polyline
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinejoin="round"
            points={data
              .map((r, i) =>
                [
                  (i * 120) / (data.length - 1) + 2,
                  min === max ? 18 : 32 - ((r.value - min) / (max - min)) * 28,
                ].join(","),
              )
              .join(" ")}
          />
        </svg>
      ) : null}
      <span>{status.label}</span>
    </div>
  )
}
