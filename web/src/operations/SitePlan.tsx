import { useEffect, useMemo, useRef, useState } from "react"
import { Layers3 } from "lucide-react"
import type { Group } from "three"
import type { Twin } from "../types"
import { drawSiteMap, siteMap } from "../viewer/siteMap"
import { type Station, statusNames } from "./site"

type Props = {
  twin: Twin
  source: Group | null
  stations: Station[]
  active?: Station
  select: (s: Station) => void
}
export function SitePlan({ twin, source, stations, active, select }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const view = useMemo(() => siteMap(twin), [twin.result])
  const [unavailable, setUnavailable] = useState(false)
  useEffect(() => {
    if (!canvas.current || !source) return
    try {
      drawSiteMap(canvas.current, source, view)
      setUnavailable(false)
    } catch {
      setUnavailable(true)
    }
  }, [view, source])
  return (
    <div className="plantPlan" role="group" aria-label="Equipment locations">
      <canvas ref={canvas} aria-label={view.name + " of " + twin.name} />
      <span className="plantPlanTitle">
        <Layers3 />
        {!source ? "Loading model" : unavailable ? "Pin positions" : view.name}
      </span>
      {stations.map((s, i) => {
        const { left, top, inside } = view.project(s.pin.a)
        if (!inside) return null
        const label =
          (s.pin.asset?.tag ? s.pin.asset.tag + " · " : "") + s.pin.label + " · " + statusNames[s.status]
        return (
          <button
            key={s.pin.id}
            className={"plantPoint flag-" + s.status}
            aria-label={"Select " + label}
            title={label}
            aria-pressed={s === active}
            onClick={() => select(s)}
            style={{ left: left + "%", top: top + "%" }}
          >
            {i + 1}
          </button>
        )
      })}
      {active && !view.project(active.pin.a).inside && <strong>Selected pin outside this view</strong>}
    </div>
  )
}
