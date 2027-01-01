import { uuid, type Asset, type InspectionItem } from "../types"

export const answers = { pending: "Pending", passed: "Pass", failed: "Fail", na: "N/A" } as const
const prompts: Record<Asset["system"], string[]> = {
  Mechanical: [
    "Equipment identification matches the register",
    "Visible casing and mounts appear intact",
    "No reported leak or abnormal noise",
  ],
  Electrical: [
    "Panel identification matches the register",
    "External covers appear intact",
    "Warning labels are legible",
  ],
  HVAC: [
    "Unit identification matches the register",
    "Visible grilles are clear",
    "No visible condensation damage",
  ],
  Plumbing: [
    "Fixture identification matches the register",
    "No visible leakage or staining",
    "Access signage is legible",
  ],
  Structure: [
    "Element location matches the register",
    "No obvious distortion or cracking",
    "No visible moisture damage",
  ],
  "Fire safety": ["Location matches the register", "Signage is visible", "Service record is current"],
  Controls: [
    "Device identification matches the register",
    "Displayed status matches the last service record",
    "External housing appears intact",
  ],
  Other: [
    "Identity and location match the register",
    "Visible condition has been documented",
    "Maintenance record is current",
  ],
}

export const blankItem = (label = ""): InspectionItem => ({
  id: uuid(),
  label,
  state: "pending",
  note: "",
})
export const inspectionTemplate = (system: Asset["system"]) => prompts[system].map(blankItem)
