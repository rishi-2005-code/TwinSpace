import { Checklist } from "./Checklist"
import { useState } from "react"
import { ArrowLeft, ClipboardCheck, CheckCircle2, Play, CalendarClock } from "lucide-react"
import { priorities, type AssetPin, type Order, type Studio, niceError } from "../types"
import {
  correctiveDraft,
  dayLabel,
  orderChange,
  newOrder,
  outcomes,
  orderStates,
  inspectOrder,
  validateInspection,
} from "./records"
import { ErrorLine, Spin } from "../ui"

export type WorkDraft = { pin: AssetPin; order?: Order; title?: string; parent?: Order }
type Props = {
  returnLabel?: string
  open: (draft: WorkDraft) => void
  assets: AssetPin[]
  studio: Studio
  initial: WorkDraft
  readOnly: boolean
  save: (s: Studio) => Promise<void>
  back: () => void
  done: (message: string) => void
  lock: (busy: boolean) => void
  busy: boolean
}
export function OrderEditor({
  returnLabel = "Work orders",
  open,
  assets,
  studio,
  initial,
  readOnly,
  save,
  back,
  done,
  busy,
  lock,
}: Props) {
  const [pinId, setPinId] = useState(initial.pin.id)
  const [order, setOrder] = useState(
    () =>
      initial.order ??
      (initial.parent
        ? correctiveDraft(initial.pin, initial.parent)
        : { ...newOrder(initial.pin), title: initial.title ?? "" }),
  )
  const [error, setError] = useState("")
  const [closing, setClosing] = useState(false)
  const previous = initial.pin.asset.orders.find((o) => o.id === order.followUpOf)
  const next = initial.pin.asset.orders.find((o) => o.followUpOf === order.id)
  const patch = (value: Partial<Order>) => setOrder({ ...order, ...value })
  const closed = order.status === "closed"
  async function submit(action: "save" | "start" | "close") {
    if (busy || readOnly || closed) return
    setError("")
    lock(true)
    try {
      let current = order
      if (action === "close") current = { ...current, status: "closed", finished: Date.now() }
      else if (action === "start") current = { ...current, status: "active" }
      const next = orderChange(studio, pinId, current)
      await save(next)
      done(
        action === "close"
          ? order.interval
            ? "Order closed and next inspection scheduled"
            : "Work order closed"
          : action === "start"
            ? "Work started"
            : "Work order saved",
      )
    } catch (e) {
      setError(niceError(e))
    } finally {
      lock(false)
    }
  }
  const failures = inspectOrder(order).failed.length
  function beginClose() {
    try {
      validateInspection({ ...order, status: "closed", result: "attention" })
      if (failures) patch({ result: "attention" })
      setClosing(true)
      setError("")
    } catch (e) {
      setError(niceError(e))
    }
  }
  const locked = closed || readOnly
  return (
    <div className="orderEdit">
      <button type="button" className="textButton subtle" onClick={back} disabled={busy}>
        <ArrowLeft />
        {returnLabel}
      </button>
      <h3>
        {closed
          ? "Completed work"
          : closing
            ? "Close work order"
            : initial.order
              ? "Work order"
              : "New work order"}
      </h3>
      {previous && (
        <div className="resolution">
          <b>Follow-up to {previous.title}</b>
          <p>{previous.resolution}</p>
          {previous.checks
            ?.filter((c) => c.state === "failed")
            .map((c) => (
              <p key={c.id}>
                {c.label} — {c.note}
              </p>
            ))}
          {locked && (
            <button
              className="textButton"
              type="button"
              onClick={() => open({ pin: initial.pin, order: previous })}
            >
              View original order
            </button>
          )}
        </div>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (!locked) void submit(closing ? "close" : "save")
        }}
      >
        <fieldset className="markFields" disabled={locked || busy || closing}>
          <label>
            Asset
            <select
              disabled={!!initial.order || !!order.followUpOf}
              value={pinId}
              onChange={(e) => {
                const target = assets.find((p) => p.id === e.target.value)!
                setPinId(target.id)
                patch({ assignee: target.asset.owner, priority: target.asset.criticality })
              }}
            >
              {assets.map((p) => (
                <option value={p.id} key={p.id}>
                  {p.asset.tag} · {p.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Work required
            <input
              autoFocus={!initial.order}
              required
              maxLength={80}
              value={order.title}
              placeholder="Inspect belt tension and bearing wear"
              onChange={(e) => patch({ title: e.target.value })}
            />
          </label>
          <div className="formRow">
            <label>
              Assigned to
              <input
                maxLength={80}
                value={order.assignee}
                placeholder="Person or team"
                onChange={(e) => patch({ assignee: e.target.value })}
              />
            </label>
            <label>
              Priority
              <select
                value={order.priority}
                onChange={(e) => patch({ priority: e.target.value as Order["priority"] })}
              >
                {priorities.map((v) => (
                  <option key={v} value={v}>
                    {v[0].toUpperCase() + v.slice(1)}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="formRow">
            <label>
              Due date
              <input
                type="date"
                required
                min="0001-01-01"
                max="9999-12-31"
                value={order.due}
                onChange={(e) => patch({ due: e.target.value })}
              />
            </label>
            <label>
              Repeat after completion (days)
              <input
                type="number"
                min={0}
                max={3650}
                step={1}
                placeholder="One time"
                value={order.interval || ""}
                onChange={(e) => patch({ interval: Number(e.target.value) })}
              />
            </label>
          </div>
        </fieldset>
        <Checklist
          system={(assets.find((p) => p.id === pinId) ?? initial.pin).asset.system}
          locked={locked || busy || closing}
          order={order}
          update={(checks) => patch({ checks })}
        />
        {order.interval > 0 && (
          <p className="helper">
            <CalendarClock />A new order is due {order.interval} days after completion.
          </p>
        )}
        {initial.order && (
          <div className="orderStamp">
            {orderStates[order.status]} · Created {new Date(order.created).toLocaleDateString()} · Due{" "}
            {dayLabel(order.due)}
          </div>
        )}
        {closed && (
          <div className="resolution">
            <b>
              {outcomes[order.result!]} · {new Date(order.finished!).toLocaleString()}
            </b>
            <p>{order.resolution}</p>
          </div>
        )}
        {order.result === "attention" && closed && (next || !readOnly) && (
          <div className="resolution">
            {next ? (
              <>
                <b>
                  {orderStates[next.status]} · {next.title}
                </b>
                <p>
                  <button
                    className="textButton"
                    type="button"
                    onClick={() => open({ pin: initial.pin, order: next })}
                  >
                    View corrective work
                  </button>
                </p>
              </>
            ) : (
              <button
                className="secondary"
                type="button"
                onClick={() => open({ pin: initial.pin, parent: order })}
              >
                Create corrective order
              </button>
            )}
          </div>
        )}
        {closing && (
          <div className="resolution">
            <label>
              Inspection outcome
              <select
                value={order.result ?? ""}
                required
                onChange={(e) => patch({ result: e.target.value as Order["result"] })}
              >
                <option value="" disabled>
                  Select an outcome
                </option>
                {Object.entries(outcomes).map(([key, text]) => (
                  <option key={key} value={key} disabled={!!failures && key !== "attention"}>
                    {text}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Completion note
              <textarea
                autoFocus
                required
                maxLength={800}
                rows={3}
                value={order.resolution}
                placeholder="Findings, action taken and next steps"
                onChange={(e) => patch({ resolution: e.target.value })}
              />
            </label>
            {order.result === "attention" && (
              <p className="helper">
                Create a separate corrective work order for any outstanding defect.
              </p>
            )}
          </div>
        )}
        <ErrorLine text={error} />
        <footer>
          {locked ? (
            <button type="button" className="primary" onClick={back}>
              Done
            </button>
          ) : (
            <>
              {initial.order && !closing && (
                <>
                  {order.status === "open" && (
                    <button
                      type="button"
                      className="secondary"
                      disabled={busy}
                      onClick={() => void submit("start")}
                    >
                      <Play />
                      Start
                    </button>
                  )}
                  <button
                    type="button"
                    className="secondary"
                    disabled={busy || !order.title.trim() || !order.due}
                    onClick={beginClose}
                  >
                    <CheckCircle2 />
                    Close order
                  </button>
                </>
              )}
              {closing && (
                <button
                  type="button"
                  className="secondary"
                  disabled={busy}
                  onClick={() => {
                    setClosing(false)
                    patch({ result: null, resolution: "" })
                    setError("")
                  }}
                >
                  Back
                </button>
              )}
              <button type="submit" className="primary" disabled={busy}>
                {busy ? <Spin /> : <ClipboardCheck />}
                {closing ? "Confirm completion" : initial.order ? "Save changes" : "Create work order"}
              </button>
            </>
          )}
        </footer>
      </form>
    </div>
  )
}
