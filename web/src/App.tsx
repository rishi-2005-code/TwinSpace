import { lazy, Suspense, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react"
import {
  ClipboardList,
  PanelsTopLeft,
  HardDrive,
  BookOpen,
  Box,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronsUpDown,
  CircleAlert,
  Clock3,
  Download,
  Ellipsis,
  FolderClosed,
  ImagePlus,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  Upload,
  UserRound,
  X,
} from "lucide-react"
import { onDevice } from "./browser/urls"
import { api, ApiError } from "./api"
import { isLate, ordersOf } from "./operations/records"
import { destination } from "./viewer/links"
import { Portfolio } from "./operations/Portfolio"
import { campusFor } from "./campuses"
import { examples } from "./samples"
import { niceError, picture, working, type Twin, type Workspace, type Change } from "./types"
import {
  RestoreDialog,
  DeviceDialog,
  AccountDialog,
  Confirm,
  Empty,
  ExportDialog,
  Guide,
  Rename,
} from "./dialogs"
import { Icon, Spin, useDismiss } from "./ui"
import { UploadBox, UploadDialog, type Draft } from "./Upload"
import type { Target } from "./operations/portfolio"
import type { ViewerHandle } from "./viewer/Viewer"

const Viewer = lazy(() => import("./viewer/Viewer"))
type Dialog =
  | "portfolio"
  | "guide"
  | "export"
  | "account"
  | "upload"
  | "restore"
  | { action: "rename" | "delete" | "reset"; twin: Twin }
const fresh = (): Twin[] =>
  examples.map((t) => {
    try {
      const json = localStorage.getItem("sample-" + t.id)
      if (json) {
        const studio = JSON.parse(json)
        if (Array.isArray(studio.marks)) return { ...t, studio }
      }
    } catch {
      /* The samples are still usable with local storage off. */
    }
    return t
  })
export default function App() {
  const [data, setData] = useState<Workspace | null>(null)
  const [demos, setDemos] = useState(fresh)
  const [selected, setSelected] = useState(() => destination(location.hash).project)
  const [viewLink, setViewLink] = useState(() => destination(location.hash).view)
  const [visit, setVisit] = useState(() => destination(location.hash).visit)
  const [failed, setFailed] = useState("")
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [backup, setBackup] = useState<File>()
  const [resumeUpload, setResumeUpload] = useState(false)
  const [draft, setDraft] = useState<Draft>({ files: [] })
  const [message, setMessage] = useState("")
  const [sidebar, setSidebar] = useState(false)
  const [collapsed, setCollapsed] = useState(false)
  const [dragging, setDragging] = useState(false)
  const viewer = useRef<ViewerHandle>(null)
  const pending = useRef<{ id: string; target: Target } | null>(null)
  const workspaceSearch = useRef<() => void>(() => {})
  const timer = useRef(0)
  const all = [...(data?.projects ?? []), ...demos]
  const active = all.find((t) => t.id === selected) ?? all[0]
  const username = data?.username ?? null
  const dueCount = ordersOf(active.studio).filter(({ order }) => isLate(order)).length
  const notify = useCallback((msg: string) => {
    clearTimeout(timer.current)
    setMessage(msg)
    timer.current = window.setTimeout(() => setMessage(""), 3800)
  }, [])
  const select = (p: Twin, target?: Target) => {
    pending.current = target ? { id: p.id, target } : null
    setViewLink("")
    setVisit(undefined)
    setSelected(p.id)
    history.replaceState(null, "", "#" + p.id)
    setSidebar(false)
  }
  useEffect(() => {
    function follow() {
      const { project, view, visit } = destination(location.hash)
      pending.current = null
      setSelected(project)
      setViewLink(view)
      setVisit(visit)
    }
    window.addEventListener("hashchange", follow)
    return () => window.removeEventListener("hashchange", follow)
  }, [])
  useEffect(() => {
    if (data && viewLink && active.id !== selected)
      notify("This view needs access to the original project and workspace.")
  }, [!!data, viewLink, active.id, selected, notify])
  const reload = useCallback(async () => {
    const next = await api.workspace()
    setData(next)
    setFailed("")
  }, [])
  const load = useCallback(() => {
    void reload().catch((e) => setFailed(niceError(e)))
  }, [reload])
  useEffect(() => {
    load()
    return () => clearTimeout(timer.current)
  }, [load])
  useEffect(() => {
    document.title = active.name + " · TwinSpace"
  }, [active.name])
  const storeTwin = useCallback((twin: Twin) => {
    setData((old) =>
      old ? { ...old, projects: old.projects.map((t) => (t.id === twin.id ? twin : t)) } : old,
    )
  }, [])
  // Refresh membership and revisions after returning to the workspace.
  // Leave an open form on its original revision so a concurrent edit conflicts.
  useEffect(() => {
    if (onDevice || !data?.username) return
    const refreshShared = () => {
      if (document.visibilityState === "visible" && !document.querySelector("dialog[open]")) load()
    }
    document.addEventListener("visibilitychange", refreshShared)
    return () => document.removeEventListener("visibilitychange", refreshShared)
  }, [load, data?.username])
  const running =
    data?.projects
      .filter(working)
      .map((t) => t.id)
      .join(",") ?? ""
  useEffect(() => {
    if (!running) return
    let live = true
    let timeout = 0
    let failures = 0
    async function poll() {
      try {
        const states = await Promise.all(running.split(",").map((id) => api.get(id)))
        if (!live) return
        failures = 0
        for (const t of states) {
          storeTwin(t)
          if (t.status === "ready") notify(t.name + " is ready")
        }
      } catch (e) {
        if (!live) return
        failures++
        if (e instanceof ApiError && [401, 404].includes(e.status)) {
          load()
          return
        }
        if (failures === 2)
          notify(
            onDevice
              ? "Reconnecting to browser storage…"
              : "Waiting for the server. Your build can keep running.",
          )
      }
      if (live) timeout = window.setTimeout(poll, failures ? 4000 : 1200)
    }
    timeout = window.setTimeout(poll, 520)
    return () => {
      live = false
      clearTimeout(timeout)
    }
  }, [running, notify, storeTwin, load])

  function restore(file?: File) {
    setDragging(false)
    setSidebar(false)
    setBackup(file)
    setDialog("restore")
  }
  function start(files: File[] = [], source?: Twin, practice = false) {
    if (onDevice && files.length === 1 && /\.twinspace$/i.test(files[0].name)) return restore(files[0])
    setDraft({ files, source, practice })
    setDragging(false)
    setSidebar(false)
    const signIn = !onDevice && !username && data?.policy?.guestBuilds === false
    setResumeUpload(signIn)
    setDialog(signIn ? "account" : "upload")
  }
  const close = () => {
    setResumeUpload(false)
    setDialog(null)
    setDraft({ files: [] })
    setBackup(undefined)
  }
  const guide = () => {
    setSidebar(false)
    setDialog("guide")
  }
  function rebuild(t: Twin) {
    if (t.sample) start([], undefined, true)
    else start([], t)
  }
  function created(t: Twin) {
    setData((old) => (old ? { ...old, projects: [t, ...old.projects] } : old))
    select(t)
    close()
  }
  async function save(t: Twin, changes: Change) {
    if (t.role === "viewer") throw new Error("You have view access to this project.")
    if (changes.studio && changes.studio.marks.length > 250)
      throw new Error("This twin already contains 250 annotations.")
    if (t.sample) {
      if (changes.studio) {
        localStorage.setItem("sample-" + t.id, JSON.stringify(changes.studio))
        setDemos((list) => list.map((s) => (s.id === t.id ? { ...s, studio: changes.studio! } : s)))
      }
      return
    }
    try {
      storeTwin(await api.edit(t, changes))
    } catch (e) {
      if (e instanceof ApiError && [401, 403, 404, 409].includes(e.status)) load()
      throw e
    }
  }
  async function remove(t: Twin) {
    if (t.sample) {
      localStorage.removeItem("sample-" + t.id)
      setDemos(fresh())
      notify("Example restored")
      return
    }
    await api.remove(t.id)
    setData((old) => (old ? { ...old, projects: old.projects.filter((p) => p.id !== t.id) } : old))
    if (active.id === t.id) select(all.find((p) => p.id !== t.id)!)
    notify("Project deleted")
  }
  async function control(t: Twin, action: "cancel" | "retry") {
    try {
      storeTwin(await api.job(t.id, action))
    } catch (e) {
      notify(niceError(e))
      load()
    }
  }
  useEffect(() => {
    const paste = (e: ClipboardEvent) => {
      if (e.clipboardData?.files.length && !dialog && data && !document.querySelector("dialog[open]")) {
        e.preventDefault()
        start([...e.clipboardData.files])
      }
    }
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !dialog) setSidebar(false)
    }
    document.addEventListener("paste", paste)
    document.addEventListener("keydown", escape)
    return () => {
      document.removeEventListener("paste", paste)
      document.removeEventListener("keydown", escape)
    }
  }, [dialog, data])

  return (
    <div
      className={"app " + (collapsed ? "collapsed " : "") + (sidebar ? "sidebarOpen" : "")}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) {
          e.preventDefault()
          if (data && !dialog) setDragging(!(e.target as HTMLElement).closest(".dropzone"))
        }
      }}
      onDragLeave={(e) => {
        if (!e.relatedTarget || !e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false)
      }}
      onDrop={(e) => {
        e.preventDefault()
        setDragging(false)
        if (!dialog && data && e.dataTransfer.files.length) start([...e.dataTransfer.files])
      }}
    >
      <header className="appHeader">
        <div className="brandArea">
          <Icon className="mobileOnly" label="Open projects" onClick={() => setSidebar(true)}>
            <Menu />
          </Icon>
          <a
            href="#"
            className="brand"
            onClick={(e) => {
              e.preventDefault()
              select(all[0])
              setCollapsed(false)
            }}
          >
            <img alt="" src="/logo.svg" />
            TwinSpace
          </a>
          <Icon
            className="collapse desktopOnly"
            label={collapsed ? "Show sidebar" : "Hide sidebar"}
            onClick={() => setCollapsed(!collapsed)}
          >
            {collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
          </Icon>
        </div>
        <nav className="crumbs" aria-label="Current project">
          <button
            className="workspaceLink"
            title="Find a twin in this workspace"
            onClick={() => {
              setCollapsed(false)
              workspaceSearch.current()
            }}
          >
            <FolderClosed />
            Workspace
          </button>
          <ChevronRight />
          <span className="headerProject">{active.name}</span>
          {active.sample && (
            <span className="sampleBadge">{campusFor(active) ? "Estimated" : "Sample"}</span>
          )}
        </nav>
        <div className="headerActions">
          <button
            className="guideLink opsButton"
            title="Operations"
            aria-label="Operations"
            disabled={active.status !== "ready" || !data}
            onClick={() => viewer.current?.operations()}
          >
            <ClipboardList />
            <span>Operations</span>
            {dueCount > 0 && <em aria-label={dueCount + " overdue work orders"}>{dueCount}</em>}
          </button>
          <button className="guideLink" aria-label="Studio guide" onClick={guide}>
            <BookOpen />
            <span>Guide</span>
          </button>
          <i />
          {collapsed && (
            <button className="primary desktopOnly" onClick={() => start()}>
              <Plus />
              New twin
            </button>
          )}
          <button
            className="secondary exportButton"
            title="Export"
            aria-label="Export"
            disabled={active.status !== "ready" || !data}
            onClick={() => setDialog("export")}
          >
            <Download />
            <span>Export</span>
          </button>
          <button
            className="mobileOnly primary newMobile"
            aria-label="Upload photos"
            onClick={() => start()}
          >
            <Upload />
            <span>
              Upload<span className="extra"> photos</span>
            </span>
          </button>
        </div>
      </header>
      {sidebar && (
        <button
          aria-label="Close sidebar"
          className="sidebarBackdrop"
          onClick={() => setSidebar(false)}
        />
      )}
      <aside className="sidebar" aria-label="Workspace">
        <div className="sidebarHeading mobileOnly">
          <span>Workspace</span>
          <Icon label="Close projects" onClick={() => setSidebar(false)}>
            <X />
          </Icon>
        </div>
        <UploadBox
          onFiles={(files) => {
            setDragging(false)
            start(files)
          }}
          guide={guide}
        />
        <ProjectList
          searchRef={workspaceSearch}
          twins={all}
          active={active}
          select={select}
          dialog={setDialog}
          rebuild={rebuild}
        />
        <button
          className="account"
          onClick={() => {
            setSidebar(false)
            setDialog("account")
          }}
        >
          <div className="avatar">
            {onDevice ? <HardDrive /> : username ? username.slice(0, 1).toUpperCase() : <UserRound />}
          </div>
          <span>
            <b>{onDevice ? "On this device" : (username ?? "Guest workspace")}</b>
            <small>
              {onDevice ? "Storage & privacy" : username ? "Manage account" : "Sign in to sync projects"}
            </small>
          </span>
          <ChevronsUpDown />
        </button>
      </aside>
      <div className="workArea">
        <button className="mobileProject mobileOnly" onClick={() => setSidebar(true)}>
          <Box />
          <b>{active.name}</b>
          {active.sample && (
            <span className="sampleBadge">{campusFor(active) ? "Estimated" : "Sample"}</span>
          )}
          <ChevronDown />
        </button>
        {failed ? (
          <Empty message={failed} action={load} />
        ) : !data ? (
          <div className="emptyPane">
            <Spin />
          </div>
        ) : active.status === "ready" ? (
          <Suspense
            fallback={
              <div className="emptyPane">
                <Spin />
              </div>
            }
          >
            <Viewer
              key={active.id}
              twin={active}
              linkedView={active.id === selected ? viewLink : ""}
              visit={active.id === selected && active.sample ? visit : undefined}
              finishVisit={() => {
                setVisit(undefined)
                history.replaceState(null, "", "#" + active.id)
              }}
              ref={(handle) => {
                viewer.current = handle
                if (handle && pending.current?.id === active.id) {
                  const { target } = pending.current
                  pending.current = null
                  handle.operations(target)
                }
              }}
              onSave={(studio) => save(active, { studio })}
              rebuild={() => rebuild(active)}
              rename={() => setDialog({ action: "rename", twin: active })}
              notify={notify}
              help={guide}
            />
          </Suspense>
        ) : (
          <Build
            key={active.id}
            twin={active}
            control={control}
            rebuild={() => rebuild(active)}
            remove={() => setDialog({ action: "delete", twin: active })}
          />
        )}
      </div>
      {dragging && (
        <div className="globalDrop">
          <div>
            <ImagePlus />
            Drop photos to build a twin
          </div>
        </div>
      )}
      {message && (
        <div className="toast" role="status">
          <Check />
          {message}
        </div>
      )}
      {dialog === "portfolio" && (
        <Portfolio
          twins={all}
          close={close}
          open={(twin, target) => {
            close()
            select(twin, target)
          }}
        />
      )}
      {dialog === "guide" && (
        <Guide close={close} practice={() => start([], undefined, true)} upload={() => start()} />
      )}
      {dialog === "upload" && (
        <UploadDialog
          close={close}
          draft={draft}
          restore={() => restore()}
          number={(data?.projects.length ?? 0) + 1}
          created={created}
        />
      )}
      {dialog === "account" && onDevice && (
        <DeviceDialog close={close} projects={data?.projects.length ?? 0} restore={() => restore()} />
      )}
      {dialog === "restore" && onDevice && (
        <RestoreDialog
          close={close}
          file={backup}
          created={(t) => {
            setBackup(undefined)
            created(t)
            notify("Backup restored as a new twin")
          }}
        />
      )}
      {dialog === "account" && !onDevice && (
        <AccountDialog
          username={username}
          registration={data?.policy?.registration ?? true}
          resumeUpload={resumeUpload}
          hasProjects={!!data?.projects.length}
          close={close}
          reload={async () => {
            await reload()
            setSelected("")
            setViewLink("")
            setVisit(undefined)
            history.replaceState(null, "", location.pathname)
            if (resumeUpload) {
              setResumeUpload(false)
              setDialog("upload")
            } else close()
          }}
        />
      )}
      {dialog === "export" && (
        <ExportDialog
          close={close}
          twin={active}
          notify={notify}
          snapshot={async () => {
            if (!viewer.current) throw new Error("The model is still opening.")
            return viewer.current.snapshot()
          }}
        />
      )}
      {dialog &&
        typeof dialog === "object" &&
        (dialog.action === "rename" ? (
          <Rename close={close} twin={dialog.twin} save={(changes) => save(dialog.twin, changes)} />
        ) : (
          <Confirm
            title={dialog.action === "reset" ? "Reset this sample?" : "Delete this twin?"}
            message={
              dialog.action === "reset"
                ? "Restore the sample and remove the changes you made to it in this browser."
                : "This permanently deletes “" +
                  dialog.twin.name +
                  "”, its photos, model, annotations and sensor history."
            }
            button={dialog.action === "reset" ? "Reset sample" : "Delete twin"}
            close={close}
            reset={dialog.action === "reset"}
            action={() => remove(dialog.twin)}
          />
        ))}
    </div>
  )
}

function ProjectList({
  twins,
  active,
  select,
  dialog,
  rebuild,
  searchRef,
}: {
  searchRef: React.Ref<() => void>
  twins: Twin[]
  active: Twin
  select: (t: Twin) => void
  dialog: (d: Dialog) => void
  rebuild: (p: Twin) => void
}) {
  const [search, setSearch] = useState(false)
  const [query, setQuery] = useState("")
  const [menu, setMenu] = useState<{ p: Twin; top: number; left: number } | null>(null)
  const menuEl = useRef<HTMLDivElement>(null)
  const searchInput = useRef<HTMLInputElement>(null)
  useImperativeHandle(
    searchRef,
    () => () => {
      setSearch(true)
      requestAnimationFrame(() => searchInput.current?.select())
    },
    [],
  )
  useDismiss(menuEl, !!menu, () => setMenu(null))
  const filtered = twins.filter((t) => {
    const campus = campusFor(t)
    const search = [t.name, t.category, campus?.aliases, campus?.location, campus ? "campus RGIPT" : ""]
      .join(" ")
      .toLowerCase()
    return query
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .every((word) => search.includes(word))
  })
  const action = (fn: () => void) => {
    setMenu(null)
    fn()
  }
  return (
    <section className="projects">
      <div className="projectBar">
        {search ? (
          <>
            <Search />
            <input
              ref={searchInput}
              aria-label="Search twins"
              autoFocus
              placeholder="Search twins"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  setSearch(false)
                  setQuery("")
                }
              }}
            />
            <Icon
              label="Close search"
              onClick={() => {
                setSearch(false)
                setQuery("")
              }}
            >
              <X />
            </Icon>
          </>
        ) : (
          <>
            <h2>My twins</h2>
            <span className="counter">{twins.length}</span>
            <Icon label="Open portfolio" onClick={() => dialog("portfolio")}>
              <PanelsTopLeft />
            </Icon>
            <Icon label="Search twins" onClick={() => setSearch(true)}>
              <Search />
            </Icon>
          </>
        )}
      </div>
      <div className="projectList" onScroll={() => setMenu(null)}>
        {filtered.map((p, i) => {
          const campus = campusFor(p)
          const first = campus && (!i || !campusFor(filtered[i - 1]))
          return (
            <div key={p.id}>
              {first && <h3 className="campusLabel">RGIPT campuses</h3>}
              <div className={"projectRow" + (active.id === p.id ? " current" : "")}>
                <button
                  className={"project" + (campus ? " campusProject" : "")}
                  title={campus ? p.name + " · " + campus.location + " · Estimated layout" : p.name}
                  onClick={() => {
                    select(p)
                    setQuery("")
                    setSearch(false)
                  }}
                  aria-current={active.id === p.id ? "true" : undefined}
                >
                  <img src={picture(p)} alt="" />
                  <span>
                    <b>{p.name}</b>
                    <small>
                      {campus ? (
                        <>
                          {campus.id === "rgipt-jais" ? "Uttar Pradesh" : "Karnataka"}
                          <i />
                          Estimated
                        </>
                      ) : working(p) ? (
                        <>
                          <Spin />
                          {p.progress}% · Building
                        </>
                      ) : p.status === "failed" ? (
                        "Build failed"
                      ) : p.status === "cancelled" ? (
                        "Cancelled"
                      ) : (
                        <>
                          {p.category}
                          {p.role && p.role !== "owner"
                            ? " · " + (p.role === "editor" ? "Editor" : "Viewer")
                            : ""}
                          {p.sample && (
                            <>
                              <i />
                              Sample
                            </>
                          )}
                        </>
                      )}
                    </small>
                  </span>
                </button>
                {p.role !== "viewer" && (
                  <Icon
                    label={"Options for " + p.name}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      if (menu?.p.id === p.id) {
                        setMenu(null)
                        return
                      }
                      const r = e.currentTarget.getBoundingClientRect()
                      setMenu({
                        p,
                        top: Math.min(window.innerHeight - 153, r.bottom + 3),
                        left: Math.min(window.innerWidth - 236, r.left - 147),
                      })
                    }}
                  >
                    <Ellipsis />
                  </Icon>
                )}
              </div>
            </div>
          )
        })}
        {!filtered.length && <p className="noTwins">No matching twins</p>}
      </div>
      {menu && (
        <div ref={menuEl} className="menu surface" style={{ top: menu.top, left: menu.left }}>
          {!menu.p.sample && (
            <button onClick={() => action(() => dialog({ action: "rename", twin: menu.p }))}>
              <Pencil />
              Edit project
            </button>
          )}
          {(!menu.p.role || menu.p.role === "owner") && (
            <>
              <button onClick={() => action(() => rebuild(menu.p))}>
                {menu.p.sample ? <Sparkles /> : <ImagePlus />}
                {menu.p.sample ? "Build from factory photos" : "Add photos & rebuild"}
              </button>
              <button
                className={menu.p.sample ? "" : "dangerText"}
                onClick={() =>
                  action(() => dialog({ action: menu.p.sample ? "reset" : "delete", twin: menu.p }))
                }
              >
                {menu.p.sample ? <RotateCcw /> : <Trash2 />}
                {menu.p.sample ? "Reset sample" : "Delete twin"}
              </button>
            </>
          )}
        </div>
      )}
    </section>
  )
}

function Build({
  twin: p,
  control,
  rebuild,
  remove,
}: {
  twin: Twin
  control: (p: Twin, action: "cancel" | "retry") => void
  rebuild: () => void
  remove: () => void
}) {
  const busy = working(p)
  return (
    <main className="buildArea">
      <div className="buildCard">
        <div className="buildPhotos">
          {p.photos.slice(0, 3).map((img) => (
            <img alt="" src={picture(p, img.id)} key={img.id} />
          ))}
        </div>
        <span className="mutedLabel">
          {p.name} · {p.photos.length} {p.photos.length === 1 ? "photo" : "photos"}
        </span>
        <h2>
          {busy ? "Building your twin" : p.status === "failed" ? "Build failed" : "Build cancelled"}
        </h2>
        {busy ? (
          <>
            <div className="progressBlock" role="status">
              <div className="split">
                <span>{p.stage}</span>
                <b>{p.progress}%</b>
              </div>
              <progress value={p.progress} max={100} />
            </div>
            <p>
              <Clock3 />
              {onDevice
                ? "Keep this tab open. Several photos can take a few minutes."
                : "You can explore other twins while this one builds."}
            </p>
            <button className="secondary" onClick={() => control(p, "cancel")}>
              Cancel build
            </button>
          </>
        ) : (
          <>
            <p>
              {p.error ? (
                <>
                  <CircleAlert />
                  {p.error}
                </>
              ) : (
                "Your photos are saved. You can restart this build at any time."
              )}
            </p>
            <div className="actions">
              <button className="primary" onClick={() => control(p, "retry")}>
                <RotateCcw />
                Retry
              </button>
              <button className="secondary" onClick={rebuild}>
                <ImagePlus />
                Change photos
              </button>
              <Icon label="Delete project" onClick={remove}>
                <Trash2 />
              </Icon>
            </div>
          </>
        )}
      </div>
    </main>
  )
}
