// Bookmarks identify a project already visible to the current workspace.
// No scene data, account details or authorization travels in the link.
export function destination(hash: string) {
  const parts = /^#([A-Za-z0-9_-]{1,64})(?:\/view\/([A-Za-z0-9_-]{1,64}))?$/.exec(hash)
  return { project: parts?.[1] ?? "", view: parts?.[2] ?? "" }
}
export function bookmark(page: string, project: string, view: string) {
  const url = new URL(page)
  const fragment = "#" + project + "/view/" + view
  if (!/^https?:$/.test(url.protocol) || destination(fragment).view !== view || !view)
    throw new Error("Open TwinSpace over HTTPS to copy a link.")
  url.search = ""
  url.username = ""
  url.password = ""
  url.hash = fragment
  return url.href
}
