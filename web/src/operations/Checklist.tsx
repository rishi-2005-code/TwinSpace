import { ClipboardList, Plus, X } from "lucide-react"
import type { Asset, InspectionItem, Order } from "../types"
import { answers, blankItem, inspectionTemplate } from "./inspection"
import { inspectOrder } from "./records"
import "./checklist.css"

interface Props {
  order: Order
  system: Asset["system"]
  locked: boolean
  update: (checks: InspectionItem[]) => void
}

export function Checklist({ order, system, locked, update }: Props) {
  const checks = order.checks ?? []
  const { total, answered, failed } = inspectOrder(order)
  const change = (id: string, patch: Partial<InspectionItem>) =>
    update(checks.map((c) => (c.id === id ? { ...c, ...patch } : c)))
  if (locked && !total) return null
  return (
    <section className="inspectionList" aria-label="Inspection checklist">
      <header>
        <b>
          <ClipboardList />
          Inspection checklist
        </b>
        {total > 0 && (
          <span aria-live="polite">
            {answered} of {total} complete {failed.length > 0 && " · " + failed.length + " failed"}
          </span>
        )}
      </header>
      {!total && (
        <p>
          Optional. Add your own checks or adapt the {system} prompts to the site’s approved procedures.
        </p>
      )}
      {checks.map((c, i) =>
        locked ? (
          <div className="checkRecord" key={c.id}>
            <b>
              {i + 1}. {c.label}
            </b>
            <strong className={c.state}>{answers[c.state]}</strong>
            {c.note && <p>{c.note}</p>}
          </div>
        ) : (
          <div className="checkItem" key={c.id}>
            <input
              value={c.label}
              aria-label={"Inspection item " + (i + 1)}
              placeholder="What should be checked?"
              required
              maxLength={80}
              onChange={(e) => change(c.id, { label: e.target.value })}
            />
            <select
              value={c.state}
              className={c.state}
              aria-label={"Finding " + (i + 1)}
              onChange={(e) => change(c.id, { state: e.target.value as InspectionItem["state"] })}
            >
              {Object.entries(answers).map(([value, name]) => (
                <option value={value} key={value}>
                  {name}
                </option>
              ))}
            </select>
            <button
              type="button"
              aria-label={"Remove inspection item " + (i + 1)}
              onClick={() => {
                if (
                  (!c.note && c.state === "pending") ||
                  window.confirm("Remove this finding and its note?")
                )
                  update(checks.filter((item) => item.id !== c.id))
              }}
            >
              <X />
            </button>
            <input
              className="checkNote"
              value={c.note}
              maxLength={240}
              aria-label={"Inspection note " + (i + 1)}
              placeholder={
                c.state === "failed"
                  ? "Describe the finding before closing"
                  : "Add a finding or reference (optional)"
              }
              onChange={(e) => change(c.id, { note: e.target.value })}
            />
          </div>
        ),
      )}
      {!locked && (
        <footer className="checkActions">
          {!total && (
            <button
              className="secondary"
              type="button"
              onClick={() => update(inspectionTemplate(system))}
            >
              Use {system} template
            </button>
          )}
          {total < 12 && (
            <button
              className="textButton"
              type="button"
              onClick={() => update([...checks, blankItem()])}
            >
              <Plus /> Add item
            </button>
          )}
        </footer>
      )}
      {!!failed.length && !locked && (
        <p className="failed">
          Add a note to each failed item. Closing this order will require follow-up.
        </p>
      )}
    </section>
  )
}
