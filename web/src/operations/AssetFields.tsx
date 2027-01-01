import { PackageCheck } from "lucide-react"
import { systems, priorities, type Asset, type Pin } from "../types"
import { newAsset } from "./records"

export function AssetFields({ pin, update }: { pin: Pin; update: (p: Pin) => void }) {
  const a = pin.asset
  const set = (fields: Partial<Asset>) => update({ ...pin, asset: { ...a!, ...fields } })
  return (
    <div className="assetForm">
      <label className="assetChoice">
        <input
          type="checkbox"
          checked={!!a}
          disabled={!!a?.orders.length}
          onChange={(e) => update({ ...pin, asset: e.target.checked ? newAsset() : null })}
        />
        <PackageCheck /> Register as an asset
      </label>
      {a && (
        <div className="assetBody">
          <div className="formRow">
            <label>
              Asset tag
              <input
                required
                maxLength={40}
                placeholder="AHU-01"
                value={a.tag}
                onChange={(e) => set({ tag: e.target.value.toUpperCase() })}
              />
            </label>
            <label>
              System
              <select
                value={a.system}
                onChange={(e) => set({ system: e.target.value as Asset["system"] })}
              >
                {systems.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
          </div>
          <div className="formRow">
            <label>
              Zone
              <input
                maxLength={80}
                placeholder="Roof · West"
                value={a.zone}
                onChange={(e) => set({ zone: e.target.value })}
              />
            </label>
            <label>
              Criticality
              <select
                value={a.criticality}
                onChange={(e) => set({ criticality: e.target.value as Asset["criticality"] })}
              >
                {priorities.map((p) => (
                  <option key={p} value={p}>
                    {p[0].toUpperCase() + p.slice(1)}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label>
            Responsible person or team
            <input
              maxLength={80}
              placeholder="Building services"
              value={a.owner}
              onChange={(e) => set({ owner: e.target.value })}
            />
          </label>
          <p className="helper">
            {a.orders.length ? a.orders.length + " work records linked. " : ""}Use Operations to schedule
            inspections and record maintenance.
          </p>
        </div>
      )}
    </div>
  )
}
