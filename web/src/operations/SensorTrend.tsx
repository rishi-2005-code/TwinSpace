import { useEffect, useState } from "react"
import { ArrowLeft, Activity, Crosshair, RefreshCw } from "lucide-react"
import { api } from "../api"
import { type Twin, type Pin, type Reading, niceError, saveFile, titleFile } from "../types"
import { ErrorLine, Spin } from "../ui"
import { csv } from "./reports"
import { isAlarm } from "./records"
import { analyze, chartScale, horizons, episodeTable } from "./trends"
import "./trends.css"

const formatValue = (n: number | null) => (n === null ? "—" : String(Number(n.toPrecision(6))))
const local = (time: number) =>
  new Date(time).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
  })

type Props = {
  twin: Twin
  pin: Pin
  recent: Reading[]
  back: () => void
  inspect: () => void
  locate: () => void
  investigate?: (title: string) => void
}
export function SensorTrend({ twin, pin, recent, back, inspect, locate, investigate }: Props) {
  const [windowMs, setWindow] = useState(0)
  const [full, setFull] = useState(recent)
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("")
  const [refresh, setRefresh] = useState(0)
  const [selected, setSelected] = useState<number | null>(null)
  const latest = recent.at(-1)?.time
  useEffect(() => {
    if (twin.sample) return
    let active = true
    setBusy(true)
    api
      .history(twin.id, pin.id)
      .then(
        (data) => {
          if (!active) return
          setFull(data)
          setError("")
        },
        (e) => {
          if (active) setError("Could not refresh readings. " + niceError(e))
        },
      )
      .finally(() => {
        if (active) setBusy(false)
      })
    return () => {
      active = false
    }
  }, [pin.id, twin.id, twin.sample, latest, refresh])
  const result = analyze(pin, full, windowMs)
  const { readings, runs, alarms, min, max, mean, gaps } = result
  const plot = chartScale(pin, readings)
  const index = selected === null ? readings.length - 1 : Math.min(selected, readings.length - 1)
  const point = readings[index]
  const X = (n: number) => 8 + 704 * plot!.x(n),
    Y = (n: number) => 6 + 164 * plot!.y(n)
  return (
    <section className="sensorHistory">
      <button className="textButton subtle" onClick={back}>
        <ArrowLeft />
        All sensors
      </button>
      <div className="trendHeader">
        <div>
          <h3>
            {pin.label}
            {pin.unit ? " (" + pin.unit + ")" : ""}
          </h3>
          <p>
            {[
              pin.asset?.tag,
              pin.asset?.zone,
              twin.sample ? "Illustrative history" : readings.length + " readings",
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
        <div className="rowActions">
          {!twin.sample && (
            <button className="secondary" onClick={() => setRefresh((n) => n + 1)} disabled={busy}>
              {busy ? <Spin /> : <RefreshCw />}Refresh
            </button>
          )}
          <button className="secondary" onClick={locate}>
            <Crosshair />
            Locate
          </button>
          <button className="primary" onClick={inspect}>
            <Activity />
            {twin.sample || twin.role === "viewer" ? "View pin" : "Record reading"}
          </button>
        </div>
      </div>
      <ErrorLine text={error} />
      <div className="trendWindows" role="group" aria-label="History window">
        {horizons.map(({ name, ms }) => (
          <button
            key={name}
            aria-pressed={windowMs === ms}
            onClick={() => {
              setWindow(ms)
              setSelected(null)
            }}
          >
            {name}
          </button>
        ))}
      </div>
      {plot && point ? (
        <>
          <div className="trendNumbers">
            {[
              ["Minimum", formatValue(min)],
              ["Mean", formatValue(mean)],
              ["Maximum", formatValue(max)],
              ["Outside limits", alarms + " / " + readings.length],
            ].map(([name, value]) => (
              <div key={name}>
                <small>{name}</small>
                <b>{value}</b>
              </div>
            ))}
          </div>
          <div className="trendPlot">
            <svg
              viewBox="0 0 720 176"
              preserveAspectRatio="none"
              role="img"
              aria-label={
                readings.length + " observations from " + local(plot.start) + " to " + local(plot.end)
              }
              onPointerMove={(e) => {
                if (e.pointerType === "touch") return
                const rect = e.currentTarget.getBoundingClientRect()
                const x = ((e.clientX - rect.left) / rect.width) * 720
                let candidate = 0
                for (let i = 1; i < readings.length; i++)
                  if (Math.abs(X(readings[i].time) - x) < Math.abs(X(readings[candidate].time) - x))
                    candidate = i
                setSelected(candidate)
              }}
            >
              {[0, 1, 2, 3, 4].map((k) => (
                <line key={k} x1="0" x2="720" y1={8 + 40 * k} y2={8 + 40 * k} stroke="#eae9f2" />
              ))}
              {[pin.low, pin.high].map(
                (v, i) =>
                  v !== null && (
                    <line
                      key={i}
                      x1="0"
                      x2="720"
                      y1={Y(v)}
                      y2={Y(v)}
                      stroke="#bf5719"
                      strokeWidth="1.5"
                      strokeDasharray="6 4"
                    />
                  ),
              )}
              {runs.map((run, i) => (
                <polyline
                  key={i}
                  fill="none"
                  stroke="#6346dc"
                  strokeWidth="2"
                  strokeLinejoin="round"
                  points={run.map((r) => X(r.time) + "," + Y(r.value)).join(" ")}
                />
              ))}
              {readings.map((r, i) =>
                isAlarm(pin, r.value) || runs.length > 1 || readings.length < 50 ? (
                  <circle
                    key={i}
                    cx={X(r.time)}
                    cy={Y(r.value)}
                    r={isAlarm(pin, r.value) ? 3 : 2}
                    fill={isAlarm(pin, r.value) ? "#c24e19" : "#6346dc"}
                  />
                ) : null,
              )}
              <line
                x1={X(point.time)}
                x2={X(point.time)}
                y1="0"
                y2="176"
                stroke="#4b4b70"
                strokeDasharray="2 3"
              />
              <circle
                cx={X(point.time)}
                cy={Y(point.value)}
                r="5"
                fill={isAlarm(pin, point.value) ? "#bf4719" : "#412aaf"}
                stroke="white"
                strokeWidth="2"
              />
            </svg>
            <div className="trendAxis">
              <span>{local(plot.start)}</span>
              <span>{local(plot.end)}</span>
            </div>
            <input
              type="range"
              min="0"
              max={readings.length - 1}
              value={index}
              aria-label="Inspect reading"
              aria-valuetext={point.value + " " + pin.unit + " at " + local(point.time)}
              onChange={(e) => setSelected(Number(e.target.value))}
            />
            <div className="trendReadout">
              <strong>
                {point.value} {pin.unit}
              </strong>
              <span>{local(point.time)}</span>
              <span>
                {twin.sample
                  ? "Illustrative"
                  : point.source === "manual"
                    ? "Manual entry"
                    : point.source === "import"
                      ? "CSV import"
                      : point.source === "device"
                        ? "Device"
                        : "Source unknown"}
              </span>
              {point.received !== undefined && point.received !== point.time && (
                <span>{formatValue((point.received - point.time) / 1000)} s delay</span>
              )}
              {isAlarm(pin, point.value) && <b>Outside limits</b>}
            </div>
            <p>
              Low {pin.low ?? "—"} · High {pin.high ?? "—"} {pin.unit}
              {gaps > 0 && " · " + gaps + " gaps longer than " + pin.staleMinutes + " min"}
            </p>
          </div>
          {result.episodes.length > 0 && (
            <section className="trendEvents">
              <div className="trendHeader">
                <h4>Threshold events ({result.episodes.length})</h4>
                <button
                  className="secondary"
                  onClick={() =>
                    saveFile(
                      new Blob([csv(episodeTable(pin, result.episodes, twin.sample))], {
                        type: "text/csv;charset=utf-8",
                      }),
                      titleFile(twin) + "-events.csv",
                    )
                  }
                >
                  Export events
                </button>
              </div>
              <p>
                Up to five recent events in this window. Gaps end an event. Times show the first and last
                readings outside the current limits.
              </p>
              {result.episodes
                .slice(-5)
                .reverse()
                .map((e, i) => (
                  <div className="trendEvent" key={i}>
                    <div>
                      <b>
                        {e.direction === "high" ? "High" : "Low"} · {e.peak} {pin.unit}
                      </b>
                      <small>
                        {e.count} {e.count === 1 ? "reading" : "readings"}
                        {e.latest ? " · includes latest" : ""}
                      </small>
                    </div>
                    <span>
                      {local(e.start)}
                      {e.count > 1 ? " – " + local(e.end) : ""}
                    </span>
                    <button
                      className="textButton"
                      onClick={() =>
                        setSelected(
                          readings.findIndex((r) => r.time === e.start && isAlarm(pin, r.value)),
                        )
                      }
                    >
                      Show on chart
                    </button>
                    {investigate && (
                      <button
                        className="secondary"
                        onClick={() =>
                          investigate(
                            (
                              "Check " +
                              e.direction +
                              " " +
                              e.peak +
                              " " +
                              pin.unit +
                              " · " +
                              local(e.start) +
                              " · " +
                              pin.label
                            ).slice(0, 80),
                          )
                        }
                      >
                        Create order
                      </button>
                    )}
                  </div>
                ))}
            </section>
          )}
        </>
      ) : (
        <div className="opsEmpty">
          {busy ? <Spin /> : <Activity />}
          <b>{busy ? "Loading readings…" : "No readings in this window"}</b>
          <p>Use All retained for the last 1,000 observations.</p>
        </div>
      )}
    </section>
  )
}
