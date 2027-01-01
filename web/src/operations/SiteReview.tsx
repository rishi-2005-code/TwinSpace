import { ChevronRight } from "lucide-react"
import { saveFile, type Twin } from "../types"
import { scaleCheck } from "./scale"
import { coverage } from "./coverage"
import { csv } from "./reports"

export function SiteReview({ sites, open }: { sites: Twin[]; open: (t: Twin) => void }) {
  const records = sites
    .filter((t) => !!t.result)
    .map((twin) => {
      const r = twin.result!
      const { gap, missing } = coverage(twin)
      const { refs, rmse } = scaleCheck(twin.studio)
      return {
        twin,
        gap,
        missing: missing.length,
        refs: refs.length,
        rmse,
        label: twin.sample
          ? "Sample"
          : r.mode === "multi"
            ? r.registered + " / " + twin.photos.length + " aligned"
            : "Single-view depth",
        scale:
          twin.studio.scale === null
            ? "Scale unknown"
            : twin.sample
              ? "Sample scale"
              : refs.length + " reference" + (refs.length === 1 ? "" : "s"),
      }
    })
  if (!records.length) return null
  const unscaled = records.filter((r) => !r.twin.studio.scale).length
  function download() {
    const rows = records.map(({ twin: t, gap, missing, refs, rmse }) => [
      t.name,
      t.id,
      t.revision,
      t.result!.mode,
      t.photos.length,
      t.result!.registered,
      t.result!.mode === "multi" ? missing : null,
      gap,
      t.result!.error,
      t.studio.scale,
      refs,
      rmse,
    ])
    const data = csv({
      heading: "Site capture review",
      labels: [
        "Site",
        "Site ID",
        "Revision",
        "Source",
        "Photos",
        "Aligned",
        "Unaligned",
        "Largest bearing gap (deg)",
        "Reprojection error (px)",
        "m per model unit",
        "Reference lengths",
        "Reference RMSE (m)",
      ],
      rows,
    })
    saveFile(new Blob([data], { type: "text/csv;charset=utf-8" }), "TwinSpace-captures.csv")
  }
  return (
    <details className="workloads siteAssessment">
      <summary>
        Capture review · {records.length} {records.length === 1 ? "site" : "sites"}
        {unscaled > 0 ? " · " + unscaled + " without scale" : ""}
      </summary>
      <p>All sites in this workspace. Choose a row for the camera map and length checks.</p>
      <div className="portfolioRows">
        {records.map(({ twin, label, scale, gap, refs, rmse }) => (
          <button key={twin.id} onClick={() => open(twin)}>
            <span>
              <b>{twin.name}</b>
              <small>
                {label}
                {gap !== null ? " · " + gap + "° largest gap" : ""}
              </small>
            </span>
            <span>
              {scale}
              {refs > 0 && rmse !== null && <small>{(rmse * 1000).toFixed(1)} mm reference RMSE</small>}
            </span>
            <ChevronRight />
          </button>
        ))}
      </div>
      <button className="textButton" onClick={download}>
        Export capture review
      </button>
    </details>
  )
}
