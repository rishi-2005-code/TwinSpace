import type { Shift, ShiftInput, ShiftPage } from "./operations/shifts"
import type { ReadingBatch, ImportResult } from "./operations/telemetry"
import type { Change, Sensors, Twin, Workspace, Member, Team, ActivityEntry } from "./types"

import { onDevice } from "./browser/urls"
const browser = onDevice ? import("./browser/store") : null

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message)
  }
}
export async function request<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  if (onDevice) throw new Error("This feature requires the self-hosted edition.")
  const response = await fetch("/api" + path, {
    method,
    headers: { "X-TwinSpace": "studio", ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  if (response.status === 204) return undefined as T
  const data = await response.json().catch(() => null)
  if (!response.ok || data == null)
    throw new ApiError(
      response.status,
      typeof data?.detail === "string"
        ? data.detail
        : "The studio server is unavailable. Refresh to reconnect.",
    )
  return data as T
}
export function upload(form: FormData, progress: (percent: number) => void, abort: AbortSignal) {
  if (browser) return browser.then((b) => b.upload(form, progress, abort))
  return new Promise<Twin>((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open("POST", "/api/projects")
    xhr.setRequestHeader("X-TwinSpace", "studio")
    xhr.responseType = "json"
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) progress(Math.round((100 * e.loaded) / e.total))
    }
    xhr.onerror = () => reject(new Error("Upload interrupted. Check your connection and retry."))
    xhr.onabort = () => reject(new Error("Upload cancelled."))
    xhr.onload = () => {
      if (xhr.status === 202 && xhr.response?.id) resolve(xhr.response)
      else
        reject(
          new ApiError(
            xhr.status,
            xhr.response?.detail ||
              "The server could not accept these photos. Try fewer or smaller images.",
          ),
        )
    }
    abort.addEventListener("abort", () => xhr.abort(), { once: true })
    xhr.send(form)
  })
}

export const api = {
  restore: (file: File) =>
    browser
      ? browser.then((b) => b.restore(file))
      : Promise.reject(new Error("Restore backups in the on-device edition.")),
  workspace: () => (browser ? browser.then((b) => b.workspace()) : request<Workspace>("/workspace")),
  login: (action: "login" | "register", username: string, password: string) =>
    request("/account/" + action, "POST", { username, password }),
  revokeSessions: () => request<{ removed: number }>("/sessions/others", "DELETE"),
  logout: () => request("/logout", "POST"),
  get: (id: string) => (browser ? browser.then((b) => b.get(id)) : request<Twin>("/projects/" + id)),
  edit: (p: Twin, change: Change) =>
    browser
      ? browser.then((b) => b.edit(p, change))
      : request<Twin>("/projects/" + p.id, "PATCH", { revision: p.revision, ...change }),
  remove: (id: string) =>
    browser ? browser.then((b) => b.remove(id)) : request("/projects/" + id, "DELETE"),
  job: (id: string, action: "cancel" | "retry") =>
    browser
      ? browser.then((b) => b.job(id, action))
      : request<Twin>("/projects/" + id + "/" + action, "POST"),
  team: (id: string) => request<Team>("/projects/" + id + "/team"),
  grant: (id: string, member: Member) =>
    request<Member>("/projects/" + id + "/team/" + encodeURIComponent(member.username), "PUT", {
      role: member.role,
    }),
  revoke: (id: string, username: string) =>
    request<void>("/projects/" + id + "/team/" + encodeURIComponent(username), "DELETE"),
  activity: (id: string) => request<ActivityEntry[]>("/projects/" + id + "/activity"),
  shifts: (pid: string, before = 0) =>
    browser
      ? browser.then((b) => b.shifts(pid, before))
      : request<ShiftPage>("/projects/" + pid + "/shifts?before=" + before),
  handover: (pid: string, entry: ShiftInput) =>
    browser
      ? browser.then((b) => b.handover(pid, entry))
      : request<Shift>("/projects/" + pid + "/shifts", "POST", entry),
  receiveShift: (pid: string, sid: string, name: string) =>
    browser
      ? browser.then((b) => b.receiveShift(pid, sid, name))
      : request<Shift>("/projects/" + pid + "/shifts/" + encodeURIComponent(sid) + "/receive", "POST", {
          name,
        }),
  sensors: (pid: string, full = false) =>
    browser
      ? browser.then((b) => b.sensors(pid))
      : request<Sensors>("/projects/" + pid + "/sensors" + (full ? "?full=true" : "")),
  history: async (pid: string, pin: string) => {
    const data = browser
      ? await (await browser).sensors(pid)
      : await request<Sensors>(
          "/projects/" + pid + "/sensors?full=true&sensor=" + encodeURIComponent(pin),
        )
    return data[pin]?.history ?? []
  },
  key: (pid: string, id: string, method = "POST") =>
    request<{ token: string }>("/projects/" + pid + "/sensors/" + id + "/key", method),
  importReadings: (pid: string, batch: ReadingBatch) =>
    browser
      ? browser.then((b) => b.importReadings(pid, batch))
      : request<ImportResult>("/projects/" + pid + "/sensors/import", "POST", batch),
  record: (pid: string, id: string, value: number) =>
    browser
      ? browser.then((b) => b.record(pid, id, value))
      : request("/projects/" + pid + "/sensors/" + id + "/values", "POST", { value }),
}
