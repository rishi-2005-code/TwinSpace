import { useRef, useState } from "react"
import { ArrowLeft, Download, FileSpreadsheet, Upload } from "lucide-react"
import { api } from "../api"
import { ErrorLine, Spin } from "../ui"
import { niceError, saveFile, titleFile, type Twin } from "../types"
import { readSheet } from "./csv"
import { csv } from "./reports"
import { reviewReadings, sensorsFor, telemetryTemplate, type ReadingPlan } from "./telemetry"

type Props = {
  twin: Twin
  busy: boolean
  lock: (value: boolean) => void
  back: () => void
  done: (message: string) => void
}
const when = (ms: number) =>
  new Date(ms).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "medium" })

export function ReadingImport({ twin, busy, lock, back, done }: Props) {
  const picker = useRef<HTMLInputElement>(null)
  const [plan, setPlan] = useState<ReadingPlan | null>(null)
  const [name, setName] = useState("")
  const [problem, setProblem] = useState("")
  const [consent, accept] = useState(false)
  const [file, setFile] = useState<File>()
  const pins = sensorsFor(twin)
  const template = telemetryTemplate(twin)
  const download = (data: string, suffix: string) =>
    saveFile(
      new Blob([data], { type: "text/csv;charset=utf-8" }),
      titleFile(twin) + "-" + suffix + ".csv",
    )
  const example = () => {
    const [row] = template.rows
    const rows = [21.4, 22.8, 24.1, 27.3, 30.1, 31.2, 28.4, 26.7].map((v, i) => [
      ...row.slice(0, 3),
      new Date(Date.now() - (9 - i) * 60000).toISOString(),
      v,
      row[5],
    ])
    return new File([csv({ ...template, rows })], "example-readings.csv", { type: "text/csv" })
  }
  async function review(source: File) {
    lock(true)
    setFile(source)
    setName(source.name)
    setProblem("")
    setPlan(null)
    accept(false)
    try {
      const text = await readSheet(source)
      const history = twin.sample ? {} : await api.sensors(twin.id, true)
      setPlan(reviewReadings(twin, history, text))
    } catch (e) {
      setProblem(niceError(e))
    } finally {
      lock(false)
    }
  }
  async function commit() {
    if (
      busy ||
      twin.sample ||
      !plan ||
      !plan.added ||
      plan.issues.length ||
      (plan.batch.retire && !consent)
    )
      return
    setProblem("")
    lock(true)
    try {
      const result = await api.importReadings(twin.id, plan.batch)
      done("Imported " + result.imported + " readings · " + plan.batch.series.length + " sensors")
    } catch (e) {
      setProblem(niceError(e))
      setPlan(null)
      accept(false)
    } finally {
      lock(false)
    }
  }
  return (
    <section className="registerReview readingImport">
      <button className="textButton subtle" disabled={busy} onClick={back}>
        <ArrowLeft /> Sensors
      </button>
      <h3>Import sensor readings</h3>
      <p>
        {twin.sample
          ? "Practice preview only. Test a file against these sample sensors without changing their history. Use a twin built from photos to save readings."
          : "Append readings to existing sensors. The import keeps the latest 1,000 per sensor. Identical readings are skipped."}
      </p>
      <div className="rowActions">
        <input
          type="file"
          hidden
          accept=".csv,text/csv"
          ref={picker}
          aria-label="Sensor readings CSV"
          onChange={(e) => {
            const file = e.target.files?.[0]
            e.target.value = ""
            if (file) void review(file)
          }}
        />
        <button className="primary" onClick={() => picker.current?.click()} disabled={busy}>
          {busy ? <Spin /> : <Upload />} Choose CSV
        </button>
        {twin.sample && (
          <button className="secondary" disabled={busy} onClick={() => void review(example())}>
            Try example
          </button>
        )}
        <button className="secondary" onClick={() => download(csv(template), "readings-template")}>
          <Download /> Template
        </button>
      </div>
      <p>
        Use the sensor ID, asset tag or unique sensor name. Match units exactly. Enter timestamps with a
        timezone, such as <code>2026-03-17T08:30:00+05:30</code>. Up to 1,000 rows per file.
      </p>
      <ErrorLine text={problem} />
      {problem && file && (
        <button disabled={busy} className="secondary" onClick={() => void review(file)}>
          Review file again
        </button>
      )}
      {plan && (
        <>
          <h4>{name}</h4>
          <div className="registerStats" role="status">
            <FileSpreadsheet />
            <strong>{plan.added} new</strong>
            <span>{plan.skipped} duplicates</span>
            <span>{plan.alarms} outside limits</span>
            <strong>{plan.issues.length} issues</strong>
          </div>
          {!!plan.issues.length && (
            <div className="registerIssues" role="alert">
              <button
                className="textButton"
                onClick={() =>
                  download(
                    csv({
                      heading: "Issues",
                      labels: ["Line", "Reason"],
                      rows: plan.issues.map((i) => [i.line, i.message]),
                    }),
                    "reading-issues",
                  )
                }
              >
                Download issues
              </button>
              <b>Correct the file before importing</b>
              {plan.issues.map((e) => (
                <p key={e.line}>
                  Line {e.line} · {e.message}
                </p>
              ))}
            </div>
          )}
          {!plan.added && !plan.issues.length && <p>All readings already exist. No changes needed.</p>}
          <div className="registerRows">
            {plan.batch.series.map((group) => {
              const pin = pins.find((p) => p.id === group.pin)!
              const values = group.samples.map((r) => r.value)
              return (
                <article key={group.pin}>
                  <span>
                    <b>{pin.asset?.tag || pin.label}</b>
                    <small>{pin.asset?.tag ? pin.label : pin.id}</small>
                  </span>
                  <span>
                    {when(group.samples[0].time)}
                    <small>to {when(group.samples.at(-1)!.time)}</small>
                  </span>
                  <span>
                    <b>{values.length} readings</b>
                    <small>
                      {Math.min(...values)} – {Math.max(...values)} {group.unit}
                    </small>
                  </span>
                </article>
              )
            })}
          </div>
          {!!plan.batch.retire && (
            <label className="trimWarning">
              <input type="checkbox" checked={consent} onChange={(e) => accept(e.target.checked)} />
              <span>
                Replace the {plan.batch.retire} oldest readings to stay within the history limit. Export
                Readings CSV first if you need to keep them.
              </span>
            </label>
          )}
          <footer>
            <button className="secondary" onClick={back} disabled={busy}>
              {twin.sample ? "Close preview" : "Cancel"}
            </button>
            {!twin.sample && (
              <button
                className="primary"
                disabled={
                  busy || !!plan.issues.length || !plan.added || (!!plan.batch.retire && !consent)
                }
                onClick={() => void commit()}
              >
                Import {plan.added} readings
              </button>
            )}
          </footer>
        </>
      )}
    </section>
  )
}
