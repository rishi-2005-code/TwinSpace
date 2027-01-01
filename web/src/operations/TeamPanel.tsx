import { useEffect, useState } from "react"
import { UserPlus, UserMinus, RefreshCw, ShieldCheck } from "lucide-react"
import { api } from "../api"
import { type Member, type Twin, type Team, type ActivityEntry, niceError } from "../types"
import { Icon, Spin, ErrorLine } from "../ui"

export function TeamPanel({ twin }: { twin: Twin }) {
  const [team, setTeam] = useState<Team | null>(null),
    [log, setLog] = useState<ActivityEntry[]>([])
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false)
  const [username, setName] = useState(""),
    [role, setRole] = useState<Member["role"]>("viewer")
  const [limit, setLimit] = useState(12)
  const id = twin.id
  async function refresh(action?: () => Promise<unknown>) {
    setBusy(true)
    setError("")
    try {
      if (action) await action()
      const [next, events] = await Promise.all([api.team(id), api.activity(id)])
      setTeam(next)
      setLog(events)
      if (action) setName("")
    } catch (e) {
      setError(niceError(e))
    } finally {
      setBusy(false)
    }
  }
  useEffect(() => {
    void refresh()
  }, [id])
  const owner = twin.role === "owner"
  return (
    <section className="teamPanel">
      <div className="sectionHeading">
        <h3>Project access</h3>
        <Icon label="Refresh activity" disabled={busy} onClick={() => void refresh()}>
          {busy ? <Spin /> : <RefreshCw />}
        </Icon>
      </div>
      <ErrorLine text={error} />
      {team && (
        <>
          <p className="helper">
            <ShieldCheck />
            {team.owner
              ? "Owner · " + team.owner
              : "Create an account to give other people access on this server."}
          </p>
          {team.members.map((m) => (
            <div key={m.username} className="teamMember">
              <b>{m.username}</b>
              {owner ? (
                <>
                  <select
                    aria-label={"Role for " + m.username}
                    value={m.role}
                    disabled={busy}
                    onChange={(e) =>
                      void refresh(() => api.grant(id, { ...m, role: e.target.value as Member["role"] }))
                    }
                  >
                    <option value="viewer">Viewer</option>
                    <option value="editor">Editor</option>
                  </select>
                  <Icon
                    label={"Revoke " + m.username}
                    disabled={busy}
                    onClick={() => {
                      if (
                        confirm(
                          "Remove access for " +
                            m.username +
                            "? Files they already saved remain available to them.",
                        )
                      )
                        void refresh(() => api.revoke(id, m.username))
                    }}
                  >
                    <UserMinus />
                  </Icon>
                </>
              ) : (
                <span>{m.role}</span>
              )}
            </div>
          ))}
          {owner && team.owner && (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                void refresh(() => api.grant(id, { username: username.trim(), role }))
              }}
            >
              <div className="teamGrant">
                <label>
                  Existing username
                  <input
                    required
                    value={username}
                    minLength={3}
                    maxLength={32}
                    pattern="[A-Za-z0-9][A-Za-z0-9_.\-]{2,31}"
                    onChange={(e) => setName(e.target.value)}
                  />
                </label>
                <label>
                  Role
                  <select value={role} onChange={(e) => setRole(e.target.value as Member["role"])}>
                    <option value="viewer">Viewer</option>
                    <option value="editor">Editor</option>
                  </select>
                </label>
                <button className="primary" disabled={busy || !username.trim()}>
                  <UserPlus />
                  Grant access
                </button>
              </div>
              <p className="helper">
                Viewers can see and export the twin, source photos, readings and activity. Editors can
                also update project data. Only the owner manages access and device keys.
              </p>
            </form>
          )}
        </>
      )}
      <h3>Activity</h3>
      {log.length === 0 && !busy && <p className="helper">No activity recorded yet.</p>}
      {log.slice(0, limit).map((event) => (
        <div className="event" key={event.id}>
          <p>{event.summary}</p>
          <small>
            {event.actor} · {new Date(event.time).toLocaleString()}
          </small>
        </div>
      ))}
      {log.length > limit && (
        <button className="textButton" onClick={() => setLimit((n) => n + 30)}>
          Show earlier events
        </button>
      )}
    </section>
  )
}
