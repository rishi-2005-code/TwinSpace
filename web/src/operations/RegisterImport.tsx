import { useRef, useState } from "react"
import { ArrowLeft, Download, FileSpreadsheet, Upload } from "lucide-react"
import { niceError, saveFile, type Studio, type Twin } from "../types"
import { ErrorLine, Spin } from "../ui"
import { applyRegister, headings, reviewRegister, totals, type RegisterPlan } from "./register"
import { readSheet } from "./csv"
import { csv } from "./reports"
import "./register.css"

interface Props {
  twin: Twin
  back: () => void
  save: (next: Studio) => Promise<void>
  lock: (busy: boolean) => void
  busy: boolean
  done: (message: string) => void
}

function template() {
  const content = csv({
    heading: "Assets",
    labels: headings,
    rows: [
      [
        "AHU-04",
        "Supply fan",
        "HVAC",
        "West bay",
        "high",
        "Facilities",
        "",
        "",
        "Verify identification",
      ],
    ],
  })
  saveFile(new Blob([content], { type: "text/csv;charset=utf-8" }), "TwinSpace-asset-template.csv")
}

export function RegisterImport({ twin, back, save, lock, busy, done }: Props) {
  const input = useRef<HTMLInputElement>(null)
  const [plan, setPlan] = useState<RegisterPlan | null>(null)
  const [error, setError] = useState("")
  const counts = plan && totals(plan)
  async function load(file: File) {
    setError("")
    setPlan(null)
    lock(true)
    try {
      setPlan(reviewRegister(twin, await readSheet(file)))
    } catch (e) {
      setError(niceError(e))
    } finally {
      lock(false)
    }
  }
  async function confirm() {
    if (busy || !plan || !counts) return
    setError("")
    lock(true)
    try {
      await save(applyRegister(twin, plan))
      done(counts.create + " assets added · " + counts.update + " updated")
    } catch (e) {
      setError(niceError(e))
    } finally {
      lock(false)
    }
  }
  return (
    <section className="registerReview">
      <button className="textButton subtle" onClick={back} disabled={busy}>
        <ArrowLeft /> Asset register
      </button>
      <h3>Import asset register</h3>
      <p>
        Match existing equipment by tag. Omit columns to keep their values. Blank notes, zones and
        responsible people clear those fields. Positions on existing tags stay fixed. Next due comes from
        work orders.
      </p>
      <div className="rowActions">
        <button className="secondary" onClick={template}>
          <Download /> CSV template
        </button>
        <input
          type="file"
          hidden
          accept=".csv,text/csv"
          ref={input}
          aria-label="Choose register file"
          onChange={(e) => {
            const file = e.target.files?.[0]
            e.target.value = ""
            if (file) void load(file)
          }}
        />
        <button className="primary" disabled={busy} onClick={() => input.current?.click()}>
          {busy ? <Spin /> : <Upload />} Choose CSV
        </button>
      </div>
      <p>UTF-8 · up to 2 MiB and 250 rows · original model coordinates in X / Y / Z order.</p>
      <ErrorLine text={error} />
      {plan && counts && (
        <>
          <div className="registerStats" role="status">
            <FileSpreadsheet />
            <strong>{counts.create} new</strong>
            <strong>{counts.update} updates</strong>
            <span>{counts.unchanged} unchanged</span>
            <span>{plan.errors.length} issues</span>
          </div>
          {!!plan.errors.length && (
            <div className="registerIssues" role="alert">
              <b>Correct the file and choose it again</b>
              {plan.errors.map((e) => (
                <p key={e.line}>
                  Line {e.line} · {e.message}
                </p>
              ))}
            </div>
          )}
          <div className="registerRows">
            {plan.rows.map((r) => (
              <article key={r.line}>
                <span>
                  <b>{r.draft.asset.tag}</b>
                  <small>Line {r.line}</small>
                </span>
                <span>
                  <b>{r.draft.label}</b>
                  <small>
                    {r.action === "update"
                      ? r.changes.join(" · ")
                      : [r.draft.asset.system, r.draft.asset.zone].filter(Boolean).join(" · ")}
                  </small>
                </span>
                <strong className={r.action}>{!r.at ? "Needs position" : r.action}</strong>
              </article>
            ))}
          </div>
          {!!counts.missing && (
            <p>New assets require a position in this model. Supply Model XYZ in local coordinates.</p>
          )}
          <footer>
            <button className="secondary" onClick={back} disabled={busy}>
              Cancel
            </button>
            <button
              className="primary"
              onClick={() => void confirm()}
              disabled={
                busy || !!plan.errors.length || !!counts.missing || (!counts.create && !counts.update)
              }
            >
              Apply changes
            </button>
          </footer>
        </>
      )}
    </section>
  )
}
