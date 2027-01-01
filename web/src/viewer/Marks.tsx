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
import { onDevice } from "../browser/urls"
import { api } from "../api"
import {
  distance,
  formatDistance,
  niceError,
  type Mark,
  type Measurement,
  type Pin,
  type Sensors,
  type Studio,
  type Twin,
} from "../types"
import { ErrorLine, Icon, Modal, Spin } from "../ui"

export function readingAlarm(pin: Pin, value: number) {
  return (pin.low !== null && value < pin.low) || (pin.high !== null && value > pin.high)
}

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
            <small>{new Date(latest.time).toLocaleString()}</small>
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
      {!onDevice && (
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
  mark: Mark
  sensors: Sensors
  save: (value: Studio) => Promise<void>
  close: () => void
  calibrate: boolean
  refresh: () => Promise<void>
}

export function MarkDialog({ mark, twin, sensors, save, close, calibrate, refresh }: MarkProps) {
  const current = twin.studio
  const original = current.marks.find((m) => m.id === mark.id)
  const [item, setItem] = useState(mark)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [calibrating, setCalibrating] = useState(calibrate)
  const [unit, setUnit] = useState(current.unit)
  const [known, setKnown] = useState("")
  const [removing, setRemoving] = useState(false)
  const [connected, setConnected] = useState(false)
  const measurement = item.kind === "distance"
  const previousSensor = original?.kind === "pin" && original.state === "sensor"
  async function persist(remove = false) {
    setBusy(true)
    setError("")
    try {
      const next: Studio = { ...current }
      if (remove) next.marks = current.marks.filter((m) => m.id !== item.id)
      else {
        if (!item.label.trim()) throw new Error("Enter a name.")
        if (item.kind === "pin" && item.low !== null && item.high !== null && item.low >= item.high)
          throw new Error("The low threshold must be smaller than the high threshold.")
        if (item.kind === "distance") {
          next.unit = unit
          if (calibrating) {
            const length = Number(known) * (unit === "ft" ? 0.3048 : 1)
            if (!(length > 0)) throw new Error("Enter a positive reference length.")
            next.scale = length / distance(item.a, item.b)
          }
        }
        next.marks = original
          ? current.marks.map((m) => (m.id === item.id ? item : m))
          : [...current.marks, item]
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
          <PinFields pin={item} sample={!!twin.sample} update={setItem} />
        ) : (
          <DistanceFields
            mark={item}
            current={current}
            unit={unit}
            setUnit={setUnit}
            calibrating={calibrating}
            setCalibrating={setCalibrating}
            known={known}
            setKnown={setKnown}
          />
        )}
      </form>
      {isSensor && (previousSensor || connected) && (
        <Monitor twin={twin} pin={item} sensors={sensors} refresh={refresh} />
      )}
      {previousSensor && !isSensor && (
        <p className="errorLine">
          <TriangleAlert />
          Saving a different pin type deletes the readings and write key.
        </p>
      )}
      <ErrorLine text={error} />
      {removing ? (
        <div className="confirmRemove">
          <p>
            Delete this {measurement ? "measurement" : "pin"}
            {previousSensor ? " and its sensor history" : ""}?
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
          {original && (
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

function PinFields({ pin, sample, update }: { pin: Pin; sample: boolean; update: (p: Pin) => void }) {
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
            {!sample && <option value="sensor">Sensor</option>}
          </select>
        </label>
        {sensor && (
          <label>
            Unit
            <input
              maxLength={16}
              placeholder="e.g. °C"
              value={pin.unit}
              onChange={(e) => update({ ...pin, unit: e.target.value })}
            />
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
      {sample && (
        <p className="helper">
          Sample edits are saved in this browser.{" "}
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
  known,
  setKnown,
}: {
  mark: Measurement
  current: Studio
  unit: Studio["unit"]
  setUnit: (u: Studio["unit"]) => void
  calibrating: boolean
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
      {calibrating && (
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
      <p className="helper">
        {calibrating ? "This updates all measurements and exports for the twin. " : ""}Always verify
        critical dimensions on site.
      </p>
    </>
  )
}
