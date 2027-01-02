import { ArrowUpRight, MapPin } from "lucide-react"
import type { Campus } from "./campuses"

export function CampusSources({ campus }: { campus: Campus }) {
  return (
    <section className="campusSources" aria-label="About this campus study">
      <h3>
        <MapPin />
        {campus.location}
      </h3>
      <p>{campus.about}</p>
      <h4>Public references from RGIPT</h4>
      <div>
        {campus.references.map(([name, url]) => (
          <a key={url} href={url} target="_blank" rel="noopener noreferrer">
            {name}
            <ArrowUpRight />
          </a>
        ))}
      </div>
      <p>Independent illustration. No official verification is implied.</p>
    </section>
  )
}
