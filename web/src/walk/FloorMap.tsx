import { useId, useMemo } from "react"
import { furniture } from "./furnish"
import { clamp } from "./motion"
import { lobby, hall, type Plan, type Box } from "./plan"
import type { Navigation } from "./scene"

type Props = { plan: Plan; here: Navigation; go?: (id: string | null) => void }
const rect = (box: Box) => ({ x: box.x - box.w / 2, y: box.z - box.d / 2, width: box.w, height: box.d })

export function FloorMap({ plan, here, go }: Props) {
  const id = useId()
  const detail = !!go
  const fittings = useMemo(() => plan.suites.map((s) => furniture(s).map((x) => x.bounds)), [plan])
  const w = plan.right - plan.left + 2
  const fullHeight = plan.length + lobby.d + 2,
    h = detail || plan.suites.length <= 8 ? fullHeight : Math.min(w * 1.36, fullHeight)
  const y = clamp(here.z - h * 0.48, -plan.length - 1, lobby.d + 1 - h)
  const target = (key: string | null, name: string) =>
    go
      ? {
          role: "button",
          tabIndex: 0,
          "aria-label": "Walk to " + name,
          onClick: () => go(key),
          onKeyDown: (e: React.KeyboardEvent) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault()
              go(key)
            }
          },
        }
      : {}
  return (
    <svg
      className={"tourPlan" + (detail ? " detail" : "") + (plan.suites.length <= 8 ? " compact" : "")}
      aria-label="Floor plan and walking direction"
      viewBox={[plan.left - 1, y, w, h].join(" ")}
      role={detail ? "group" : "img"}
    >
      <defs>
        <linearGradient id={id} gradientTransform="rotate(90 .5 .5)">
          <stop offset="0" stopColor="#856aff" stopOpacity="0" />
          <stop offset="1" stopColor="#967aff" stopOpacity=".85" />
        </linearGradient>
      </defs>
      <rect x={-hall} y={-plan.length} width={hall * 2} height={plan.length} className="tourHall" />
      {plan.suites.map((s, i) => (
        <g
          key={s.room.id}
          className={here.id === s.room.id ? "current" : ""}
          {...target(s.room.id, s.room.name)}
        >
          <title>{s.room.name}</title>
          <rect {...rect(s)} className="tourSuite" />
          {fittings[i].map((b, j) => (
            <rect key={j} {...rect(b)} rx=".11" className="tourFitting" />
          ))}
          <text x={s.x} y={s.z + 0.045}>
            {String(s.index + 1).padStart(2, "0")}
          </text>
        </g>
      ))}
      <g className={here.z >= 0 ? "current" : ""} {...target(null, "Lobby")}>
        <rect {...rect(lobby)} className="tourSuite" />
        <text x="0" y={lobby.z - 1.14} className="tourFoyer">
          LOBBY
        </text>
      </g>
      {plan.walls.map((b, i) => (
        <rect {...rect(b)} key={i} className="tourWall" />
      ))}
      <g
        pointerEvents="none"
        transform={
          "translate(" + here.x + " " + here.z + ") rotate(" + (-here.yaw * 180) / Math.PI + ")"
        }
      >
        <path d="M0 0L-2.68 -4.2Q0 -6 2.68 -4.2Z" fill={"url(#" + id + ")"} />
        <circle r=".77" fill="#faf9ff" stroke="#6747ee" strokeWidth=".14" />
        <path d="M0 -.64L.5 .47L0 .26L-.5 .47Z" fill="#5d3bec" />
      </g>
    </svg>
  )
}
