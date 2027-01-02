import { ChevronLeft, ChevronRight, ClipboardList, Crosshair, Flag, X } from "lucide-react"
import { actionOf, assetOf, statusNames, type Station } from "../operations/site"
import type { WorkDraft } from "../operations/OrderEditor"
import { dayLabel } from "../operations/records"
import "./inspection.css"

type Props = {
  stations: Station[]
  index: number
  sample: boolean
  editable: boolean
  go: (index: number) => void
  manage: (work: WorkDraft) => void
  end: () => void
}
export function Inspection({ stations, index, sample, editable, go, manage, end }: Props) {
  const s = stations[index]
  if (!s) return null
  const pin = s.pin,
    asset = assetOf(s),
    order = actionOf(s),
    reading = s.sensor?.last
  return (
    <section className={"tourBar inspectionCard flag-" + s.status} aria-label="Virtual inspection">
      <header>
        <span>
          {sample ? "Sample · " : ""}Stop {index + 1} of {stations.length}
        </span>
        <button onClick={end} aria-label="End inspection round" title="End round">
          <X />
        </button>
      </header>
      <div aria-live="polite">
        <strong>
          {asset ? asset.asset.tag + " · " : ""}
          {pin.label}
        </strong>
        <small>{s.concerns.join(" · ") || statusNames[s.status]}</small>
        {reading && (
          <p>
            {reading.value} {pin.unit} ·{" "}
            {new Date(reading.time).toLocaleString(undefined, {
              month: "short",
              day: "numeric",
              hour: "numeric",
              minute: "2-digit",
            })}
          </p>
        )}
      </div>
      {asset && (order || editable) && (
        <button className="inspectionWork" onClick={() => manage({ pin: asset, order })}>
          <ClipboardList />
          <span>
            {order?.title ?? "New work order"}
            {order && (
              <em>
                {order.status === "closed" ? "Review finding" : "Due " + dayLabel(order.due)} ·{" "}
                {order.assignee || "Unassigned"}
              </em>
            )}
          </span>
          <ChevronRight />
        </button>
      )}
      <footer>
        <button onClick={() => go(index - 1)} aria-label="Previous stop" disabled={index === 0}>
          <ChevronLeft />
        </button>
        <button onClick={() => go(index)} title="Recenter on equipment">
          <Crosshair />
          Recenter
        </button>
        {index + 1 < stations.length ? (
          <button onClick={() => go(index + 1)}>
            Next stop
            <ChevronRight />
          </button>
        ) : (
          <button onClick={end}>
            <Flag />
            End round
          </button>
        )}
      </footer>
    </section>
  )
}
