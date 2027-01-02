import { useState } from "react"
import {
  Activity,
  Check,
  Copy,
  KeyRound,
  MapPin,
  Radio,
  Ruler,
  Trash2,
  TriangleAlert,
} from "lucide-react"
import { validateAsset, isAlarm } from "../operations/records"
import { referenceLength, toDisplay } from "../operations/scale"
import { AssetFields } from "../operations/AssetFields"
import { onDevice } from "../browser/urls"
import { api } from "../api"
import {
  distance,
  formatDistance,
  niceError,
  type Measurement,
  type Pin,
  type Sensors,
  type Studio,
  type Twin,
} from "../types"
import { ErrorLine, Icon, Modal, Spin } from "../ui"

export const readingAlarm = isAlarm

interface MonitorProps {
  twin: Twin
  pin: Pin
  sensors: Sensors
  refresh: () => Promise<void>
}
function Monitor({ twin, pin, sensors, refresh }: MonitorProps) {
  const state = sensors[pin.id]
  const values = state?.history ?? []
  const latest = values.at(-1)
  const [key, setKey] = useState("")
  const [input, setInput] = useState("")
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState("")
  const min = Math.min(...values.map((p) => p.value)),
    max = Math.max(...values.map((p) => p.value))
  const command =
    'curl -X POST "' +
    location.origin +
    "/api/ingest/" +
    twin.id +
    "/" +
    pin.id +
    '" -H "Content-Type: application/json" -H "Authorization: Bearer ' +
    key +
    '" -d \'{"value": 21.5}\''
  const run = async (task: () => Promise<void>) => {
    setBusy(true)
    setError("")
    try {
      await task()
      await refresh()
    } catch (e) {
      setError(niceError(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="monitor">
      <h3>
        <Activity />
        Sensor readings
      </h3>
      {latest ? (
        <div className="readout">
          <div>
            <b className={readingAlarm(pin, latest.value) ? "alarm" : ""}>
              {latest.value} {pin.unit}
            </b>
            <small>
              {new Date(latest.time).toLocaleString()}
              {latest.source && latest.source !== "unknown"
                ? " · " +
                  (latest.source === "manual"
                    ? "Manual entry"
                    : latest.source === "import"
                      ? "CSV import"
                      : "Device")
                : ""}
            </small>
          </div>
          {values.length > 1 && (
            <svg
              viewBox="0 0 160 46"
              aria-label={"Last " + values.length + " readings. Minimum " + min + ", maximum " + max}
            >
              <polyline
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinejoin="round"
                points={values
                  .map((p, i) =>
                    [
                      2 + (156 * i) / (values.length - 1),
                      max === min ? 23 : 43 - (40 * (p.value - min)) / (max - min),
                    ].join(","),
                  )
                  .join(" ")}
              />
            </svg>
          )}
        </div>
      ) : (
        <p className="helper">
          {onDevice
            ? "Record a reading below to track changes on this device."
            : "No data yet. Record a value or connect a device using a write-only key."}
        </p>
      )}
      {latest && readingAlarm(pin, latest.value) && (
        <p className="errorLine">
          <TriangleAlert />
          Outside the range set for this pin
        </p>
      )}
      {!twin.sample && twin.role !== "viewer" && (
        <form
          className="inlineForm"
          onSubmit={(e) => {
            e.preventDefault()
            void run(async () => {
              await api.record(twin.id, pin.id, Number(input))
              setInput("")
            })
          }}
        >
          <input
            type="number"
            aria-label="New reading"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={"Value" + (pin.unit ? " (" + pin.unit + ")" : "")}
            step="any"
            required
          />
          <button className="secondary" disabled={busy}>
            Record
          </button>
        </form>
      )}
      {!twin.sample && !onDevice && (!twin.role || twin.role === "owner") && (
        <div className="tokenArea">
          <button
            type="button"
            className="textButton"
            disabled={busy}
            onClick={() => {
              if (
                state?.connected &&
                !window.confirm("Replace this sensor’s write key? The original key will stop working.")
              )
                return
              void run(async () => {
                setKey((await api.key(twin.id, pin.id)).token)
                setCopied(false)
              })
            }}
          >
            <KeyRound />
            {state?.connected ? "Replace write key" : "Create write key"}
          </button>
          {state?.connected && (
            <button
              type="button"
              className="textButton dangerText"
              disabled={busy}
              onClick={() => {
                if (window.confirm("Revoke this sensor’s write key?"))
                  void run(async () => {
                    await api.key(twin.id, pin.id, "DELETE")
                    setKey("")
                  })
              }}
            >
              Revoke key
            </button>
          )}
        </div>
      )}
      {!onDevice && key && (
        <div className="keyBlock">
          <p className="helper">
            Copy this command now. The key is shown once. Replace the sample value with a real reading.
            The device needs access to this server.
          </p>
          <code>{command}</code>
          <button
            className="textButton"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(command)
                setCopied(true)
              } catch {
                setError("Copy the command from the text above.")
              }
            }}
          >
            {copied ? <Check /> : <Copy />}
            {copied ? "Copied" : "Copy command"}
          </button>
        </div>
      )}
      <ErrorLine text={error} />
    </div>
  )
}

interface MarkProps {
  twin: Twin
  mark: Measurement | Pin
  sensors: Sensors
  save: (value: Studio) => Promise<void>
  close: () => void
  calibrate: boolean
  refresh: () => Promise<void>
}

export function MarkDialog({ mark, twin, sensors, save, close, calibrate, refresh }: MarkProps) {
  const readOnly = twin.role === "viewer"
  const current = twin.studio
  const original = current.marks.find((m) => m.id === mark.id)
  const [item, setItem] = useState(mark)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [calibrating, setCalibrating] = useState(calibrate)
  const [unit, setUnit] = useState(current.unit)
  const existingReference = mark.kind === "distance" ? mark.referenceMetres : null
  const [known, setKnown] = useState(() =>
    existingReference ? String(toDisplay(existingReference, current.unit)) : "",
  )
  const [checking, setChecking] = useState(!!existingReference)
  const [removing, setRemoving] = useState(false)
  const [connected, setConnected] = useState(false)
  const measurement = item.kind === "distance"
  const previousSensor = original?.kind === "pin" && original.state === "sensor"
  const unitLocked = !!(
    previousSensor &&
    (sensors[mark.id]?.history.length || sensors[mark.id]?.connected)
  )
  const ownerDelete =
    twin.role === "editor" && original?.kind === "pin" && (!!original.asset?.orders.length || unitLocked)
  async function persist(remove = false) {
    if (readOnly) return
    setBusy(true)
    setError("")
    try {
      const next: Studio = { ...current }
      if (remove) next.marks = current.marks.filter((m) => m.id !== item.id)
      else {
        if (item.kind === "pin") {
          if (item.asset) validateAsset(item.asset, current, item.id)
          if (
            [item.low, item.high].some((n) => n !== null && (!Number.isFinite(n) || Math.abs(n) > 1e12))
          )
            throw new Error("Use sensor limits between −10¹² and 10¹².")
        }
        if (!item.label.trim()) throw new Error("Enter a name.")
        if (item.kind === "pin" && item.low !== null && item.high !== null && item.low >= item.high)
          throw new Error("The low threshold must be smaller than the high threshold.")
        const updated =
          item.kind === "distance"
            ? { ...item, referenceMetres: calibrating || checking ? referenceLength(known, unit) : null }
            : item
        if (updated.kind === "distance") {
          next.unit = unit
          if (calibrating) {
            next.scale = updated.referenceMetres! / distance(updated.a, updated.b)
            if (!(next.scale > 0 && next.scale <= 1e7))
              throw new Error("Choose a longer span or check your reference length.")
          }
        }
        next.marks = original
          ? current.marks.map((m) => (m.id === item.id ? updated : m))
          : [...current.marks, updated]
      }
      await save(next)
      if (!remove && item.kind === "pin" && item.state === "sensor" && !previousSensor) {
        setConnected(true)
        await refresh()
      } else close()
    } catch (e) {
      setError(niceError(e))
    } finally {
      setBusy(false)
    }
  }
  const heading = measurement
    ? calibrating
      ? "Set model scale"
      : "Measurement"
    : original
      ? "Edit pin"
      : "Add a pin"
  const isSensor = item.kind === "pin" && item.state === "sensor"
  return (
    <Modal title={heading} close={close} locked={busy} className="markModal">
      <form
        id="annotationForm"
        onSubmit={(e) => {
          e.preventDefault()
          void persist()
        }}
      >
        <fieldset disabled={readOnly} className="markFields">
          <label>
            {measurement ? "Measurement name" : "Pin name"}
            <input
              required
              maxLength={80}
              data-focus={!measurement || undefined}
              value={item.label}
              onChange={(e) => setItem({ ...item, label: e.target.value })}
              placeholder="e.g. North entrance"
            />
          </label>
          {item.kind === "pin" ? (
            <PinFields unitLocked={unitLocked} pin={item} sample={!!twin.sample} update={setItem} />
          ) : (
            <DistanceFields
              mark={item}
              current={current}
              unit={unit}
              setUnit={(u) => {
                if (u !== unit && known && Number(known) > 0)
                  setKnown(
                    String(
                      Number(toDisplay(Number(known) * (unit === "m" ? 1 : 0.3048), u).toPrecision(12)),
                    ),
                  )
                setUnit(u)
              }}
              checking={checking}
              setChecking={setChecking}
              calibrating={calibrating}
              setCalibrating={setCalibrating}
              known={known}
              setKnown={setKnown}
            />
          )}
        </fieldset>
      </form>
      {isSensor && (previousSensor || connected) && (
        <Monitor twin={twin} pin={item} sensors={sensors} refresh={refresh} />
      )}
      {ownerDelete && <p className="helper">Only the owner can delete this record.</p>}
      {previousSensor && !isSensor && (
        <p className="errorLine">
          <TriangleAlert />
          Saving a different pin type deletes the readings and write key.
        </p>
      )}
      <ErrorLine text={error} />
      {readOnly ? (
        <footer>
          <span className="helper">Viewer access</span>
          <button className="primary" onClick={close}>
            Done
          </button>
        </footer>
      ) : removing ? (
        <div className="confirmRemove">
          <p>
            Delete this {measurement ? "measurement" : "pin"}
            {previousSensor ? " and its sensor history" : ""}
            {item.kind === "pin" && item.asset?.orders.length ? " and all linked work records" : ""}?
            {measurement && current.scale !== null ? " Model scale will be preserved." : ""}
          </p>
          <footer>
            <button className="secondary" onClick={() => setRemoving(false)}>
              Keep
            </button>
            <button className="danger" onClick={() => persist(true)} disabled={busy}>
              <Trash2 />
              Delete
            </button>
          </footer>
        </div>
      ) : (
        <footer>
          {original && !ownerDelete && (
            <Icon
              label={measurement ? "Delete measurement" : "Delete pin"}
              className="dangerText removeMark"
              disabled={busy}
              onClick={() => setRemoving(true)}
            >
              <Trash2 />
            </Icon>
          )}
          <button type="button" className="secondary" onClick={close} disabled={busy}>
            {connected ? "Close" : "Cancel"}
          </button>
          <button className="primary" form="annotationForm" type="submit" disabled={busy}>
            {busy ? <Spin /> : measurement ? <Ruler /> : <MapPin />}
            {calibrating
              ? "Set scale"
              : original
                ? "Save changes"
                : measurement
                  ? "Save measurement"
                  : "Save pin"}
          </button>
        </footer>
      )}
    </Modal>
  )
}

function PinFields({
  pin,
  sample,
  update,
  unitLocked,
}: {
  pin: Pin
  unitLocked: boolean
  sample: boolean
  update: (p: Pin) => void
}) {
  const sensor = pin.state === "sensor"
  return (
    <>
      <div className="formRow">
        <label>
          Type
          <select
            value={pin.state}
            onChange={(e) => update({ ...pin, state: e.target.value as Pin["state"] })}
          >
            <option value="info">Note</option>
            <option value="check">Needs inspection</option>
            <option value="done">Resolved</option>
            {(!sample || sensor) && <option value="sensor">Sensor</option>}
          </select>
        </label>
        {sensor && (
          <label>
            Unit
            <input
              maxLength={16}
              placeholder="e.g. °C"
              readOnly={unitLocked}
              value={pin.unit}
              onChange={(e) => update({ ...pin, unit: e.target.value })}
            />
            {unitLocked && <small className="helper">Use a new sensor for a different unit.</small>}
          </label>
        )}
      </div>
      {sensor && (
        <>
          <div className="formRow">
            <label>
              Low threshold
              <input
                type="number"
                step="any"
                placeholder="Optional"
                value={pin.low ?? ""}
                onChange={(e) => update({ ...pin, low: e.target.value ? Number(e.target.value) : null })}
              />
            </label>
            <label>
              High threshold
              <input
                type="number"
                step="any"
                placeholder="Optional"
                value={pin.high ?? ""}
                onChange={(e) =>
                  update({ ...pin, high: e.target.value ? Number(e.target.value) : null })
                }
              />
            </label>
          </div>
          <label>
            Stale after (minutes)
            <input
              type="number"
              min={0}
              max={525600}
              placeholder="Optional"
              value={pin.staleMinutes || ""}
              onChange={(e) => update({ ...pin, staleMinutes: Number(e.target.value) || 0 })}
            />
          </label>
          <p className="helper">
            <Radio />
            {onDevice
              ? "Save this pin to add readings on this device."
              : "Save this pin to add readings or connect a sensor."}
          </p>
        </>
      )}
      <label>
        Notes
        <textarea
          placeholder="Describe this location or asset…"
          value={pin.body}
          maxLength={1500}
          rows={3}
          onChange={(e) => update({ ...pin, body: e.target.value })}
        />
      </label>
      <AssetFields pin={pin} update={update} />
      {sample && (
        <p className="helper">
          {sensor ? "Illustrative readings. " : ""}Sample edits are saved in this browser.{" "}
          {onDevice
            ? "Create your own twin to record sensor readings."
            : "Sensor connections are available on your own twins."}
        </p>
      )}
    </>
  )
}

function DistanceFields({
  mark,
  current,
  unit,
  setUnit,
  calibrating,
  setCalibrating,
  checking,
  setChecking,
  known,
  setKnown,
}: {
  mark: Measurement
  current: Studio
  unit: Studio["unit"]
  setUnit: (u: Studio["unit"]) => void
  calibrating: boolean
  checking: boolean
  setChecking: (v: boolean) => void
  setCalibrating: (state: boolean) => void
  known: string
  setKnown: (v: string) => void
}) {
  return (
    <>
      <div className="distanceValue">
        <Ruler />
        <div>
          <small>{current.scale ? "Estimated distance" : "Unscaled distance"}</small>
          <strong>{formatDistance(mark, { ...current, unit })}</strong>
        </div>
        {(current.scale || calibrating) && (
          <div className="toggle">
            <button type="button" aria-pressed={unit === "m"} onClick={() => setUnit("m")}>
              m
            </button>
            <button type="button" aria-pressed={unit === "ft"} onClick={() => setUnit("ft")}>
              ft
            </button>
          </div>
        )}
      </div>
      <label className="checkLabel">
        <input
          type="checkbox"
          checked={calibrating}
          onChange={(e) => setCalibrating(e.target.checked)}
        />
        Use this length to set model scale
      </label>
      {!calibrating && current.scale && (
        <label className="checkLabel">
          <input type="checkbox" checked={checking} onChange={(e) => setChecking(e.target.checked)} />
          Compare with a known site length
        </label>
      )}
      {(calibrating || checking) && (
        <label>
          Known length in {unit === "m" ? "metres" : "feet"}
          <input
            type="number"
            step="any"
            min=".00001"
            placeholder="Enter the real length"
            required
            data-focus
            value={known}
            onChange={(e) => setKnown(e.target.value)}
          />
        </label>
      )}
      {checking && !calibrating && current.scale && Number(known) > 0 && (
        <p className="helper">
          Difference from the site length is{" "}
          {(
            100 *
            (toDisplay(distance(mark.a, mark.b) * current.scale, unit) / Number(known) - 1)
          ).toFixed(2)}
          %. Saving adds this comparison to Scan quality and leaves the scale unchanged.
        </p>
      )}
      <p className="helper">
        {calibrating ? "This updates all measurements and exports for the twin. " : ""}Always verify
        critical dimensions on site.
      </p>
    </>
  )
}
