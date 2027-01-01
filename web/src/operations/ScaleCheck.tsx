import { useState } from "react"
import { Check, Scale } from "lucide-react"
import { niceError, type Studio } from "../types"
import { ErrorLine, Spin } from "../ui"
import { comparison, prettyLength, scaleCheck } from "./scale"

export function ScaleCheck({
  studio,
  save,
  editable,
  busy,
  lock,
}: {
  studio: Studio
  save: (studio: Studio) => Promise<void>
  editable: boolean
  busy: boolean
  lock: (s: boolean) => void
}) {
  const [preview, setPreview] = useState(false),
    [error, setError] = useState("")
  const { refs, fit, fitRmse, rmse } = scaleCheck(studio)
  const current = studio.scale
  if (current === null) return null
  const target = preview && fit ? fit : current
  const change = fit ? 100 * (fit / current - 1) : 0
  const format = (m: number) => prettyLength(m, studio.unit)
  async function apply() {
    if (!fit || busy || !editable) return
    lock(true)
    setError("")
    try {
      await save({ ...studio, scale: fit })
      setPreview(false)
    } catch (e) {
      setError(niceError(e))
    } finally {
      lock(false)
    }
  }
  return (
    <section className="scaleChecks">
      <h3>Scale check</h3>
      <p>
        Use Measure (M) to compare a span with a known site length. Pick distant landmarks in different
        parts of the model.
      </p>
      {refs.length > 0 && (
        <>
          <div className="scaleGrid">
            <b>Span</b>
            <b>Site</b>
            <b>{preview ? "Proposed" : "Model"}</b>
            <b>Difference</b>
          </div>
          {refs.map((m) => {
            const { expected, estimated, percent } = comparison(m, target)!
            return (
              <div className="scaleGrid" key={m.id}>
                <span>{m.label}</span>
                <span>{format(expected)}</span>
                <span>{format(estimated)}</span>
                <span>
                  {percent > 0 ? "+" : ""}
                  {percent.toFixed(2)}%
                </span>
              </div>
            )
          })}
          {refs.length === 1 ? (
            <p>Save another known span to compare scale across the model.</p>
          ) : (
            <>
              <p>
                Root mean square error <b>{format(rmse!)}</b>
                {preview && fitRmse !== null && (
                  <>
                    {" "}
                    → <b>{format(fitRmse)}</b>
                  </>
                )}
                . The fit uses all saved lengths. Verify a separate dimension on site.
              </p>
              {editable && fit && Math.abs(change) > 0.00001 && (
                <>
                  {preview && (
                    <p className="fitWarning">
                      Applying this fit changes all lengths by {change.toFixed(2)}% and recalculates
                      areas and calibrated exports.
                    </p>
                  )}
                  <div className="rowActions">
                    <button className="secondary" disabled={busy} onClick={() => setPreview(!preview)}>
                      <Scale />
                      {preview ? "Keep current scale" : "Preview least-squares fit"}
                    </button>
                    {preview && (
                      <button className="primary" disabled={busy} onClick={apply}>
                        {busy ? <Spin /> : <Check />}Apply fit
                      </button>
                    )}
                  </div>
                </>
              )}
              {fit && Math.abs(change) <= 0.00001 && (
                <p>The current scale fits the saved lengths by least squares.</p>
              )}
              <ErrorLine text={error} />
            </>
          )}
        </>
      )}
    </section>
  )
}
