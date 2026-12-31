import type { Change, Sensors, Twin, Workspace } from "./types"

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message)
  }
}
export async function request<T>(path: string, method = "GET", body?: unknown): Promise<T> {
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
  workspace: () => request<Workspace>("/workspace"),
  login: (action: "login" | "register", username: string, password: string) =>
    request("/account/" + action, "POST", { username, password }),
  logout: () => request("/logout", "POST"),
  get: (id: string) => request<Twin>("/projects/" + id),
  edit: (p: Twin, change: Change) =>
    request<Twin>("/projects/" + p.id, "PATCH", { revision: p.revision, ...change }),
  remove: (id: string) => request("/projects/" + id, "DELETE"),
  job: (id: string, action: "cancel" | "retry") =>
    request<Twin>("/projects/" + id + "/" + action, "POST"),
  sensors: (pid: string) => request<Sensors>("/projects/" + pid + "/sensors"),
  key: (pid: string, id: string, method = "POST") =>
    request<{ token: string }>("/projects/" + pid + "/sensors/" + id + "/key", method),
  record: (pid: string, id: string, value: number) =>
    request("/projects/" + pid + "/sensors/" + id + "/values", "POST", { value }),
}
