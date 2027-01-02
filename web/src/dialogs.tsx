import { useState, type ReactNode } from "react"
import {
  ArrowRight,
  Archive,
  Building2,
  FolderInput,
  Box,
  Camera,
  ChartScatter,
  Check,
  ChevronRight,
  CircleHelp,
  Code2,
  Download,
  Image,
  Images,
  LockKeyhole,
  LogIn,
  LogOut,
  Move3d,
  RotateCcw,
  ScanLine,
  Trash2,
  UserPlus,
} from "lucide-react"
import { api } from "./api"
import { exportProject, type ExportKind } from "./exports"
import { categories, niceError, type Category, type Change, type Twin } from "./types"
import { ErrorLine, Modal, Spin } from "./ui"

export function ExportDialog({
  twin,
  close,
  snapshot,
  notify,
}: {
  twin: Twin
  close: () => void
  snapshot: () => Promise<Blob>
  notify: (text: string) => void
}) {
  const [kind, setKind] = useState<ExportKind>("glb")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const choices: [ExportKind, ReactNode, string, string][] = [
    ["glb", <Box />, "3D model", "Textured mesh with scale and annotation metadata"],
    [
      "ifc",
      <Building2 />,
      "BIM reference",
      twin.studio.scale
        ? "IFC4 surface, asset locations, measurements and work orders"
        : "Set a known length in Twin details to export in metres",
    ],
    ["ply", <ChartScatter />, "Point cloud", "Colored points for CloudCompare or MeshLab"],
    ["png", <Image />, "Snapshot", "Current camera view without the studio controls"],
    ["json", <Code2 />, "Project data", "Camera poses, measurements and pins"],
  ]
  if (!twin.sample && (!twin.role || twin.role === "owner"))
    choices.push([
      "twinspace",
      <Archive />,
      "Project backup",
      "Photos, model, scale, assets, work orders and readings",
    ])
  async function run() {
    setBusy(true)
    try {
      await exportProject(twin, kind, snapshot)
      close()
      notify(kind === "twinspace" ? "Project backup downloaded" : "Exported " + kind.toUpperCase())
    } catch (e) {
      setError(niceError(e))
      setBusy(false)
    }
  }
  return (
    <Modal title="Export twin" description={twin.name} close={close} locked={busy}>
      <div className="choices">
        {choices.map(([id, icon, title, description]) => (
          <button
            disabled={id === "ifc" && !twin.studio.scale}
            key={id}
            onClick={() => {
              setError("")
              setKind(id)
            }}
            aria-pressed={kind === id}
            className="optionLine"
          >
            {icon}
            <span>
              <b>
                {title} <em>{id.toUpperCase()}</em>
              </b>
              <small>{description}</small>
            </span>
            <span className="check">{id === kind && <Check />}</span>
          </button>
        ))}
      </div>
      {(kind === "glb" || kind === "ply") && (
        <p className="helper">
          {twin.studio.scale
            ? "Coordinates are exported in metres."
            : "The model uses relative units. Set a known length with the ruler to export in metres."}
        </p>
      )}
      {kind === "ifc" && (
        <p className="helper">
          Local Z-up coordinates in metres. This file contains a reference mesh and work records,
          including names and notes. No photo textures or device keys.
        </p>
      )}
      {kind === "twinspace" && (
        <p className="helper">
          This file contains unencrypted photos and site data. Keep it private. Restore in the on-device
          edition. Device keys and team access are excluded.
        </p>
      )}
      <ErrorLine text={error} />
      <footer>
        <button className="secondary" onClick={close} disabled={busy}>
          Cancel
        </button>
        <button className="primary" onClick={run} disabled={busy}>
          {busy ? <Spin /> : <Download />}Download {kind === "twinspace" ? "backup" : kind.toUpperCase()}
        </button>
      </footer>
    </Modal>
  )
}

export function RestoreDialog({
  file,
  close,
  created,
}: {
  file?: File
  close: () => void
  created: (t: Twin) => void
}) {
  const [source, setSource] = useState(file)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  async function restore() {
    if (!source || busy) return
    setBusy(true)
    setError("")
    try {
      created(await api.restore(source))
    } catch (e) {
      setError(niceError(e))
      setBusy(false)
    }
  }
  return (
    <Modal
      title="Restore a backup"
      description="Open a .twinspace file as a new project in this browser."
      close={close}
      locked={busy}
    >
      <label className="restorePicker">
        <FolderInput />
        <span>{source?.name || "Choose a .twinspace backup"}</span>
        <input
          type="file"
          aria-label="Choose backup"
          disabled={busy}
          accept=".twinspace"
          onChange={(e) => {
            setSource(e.target.files?.[0])
            setError("")
          }}
        />
      </label>
      <p className="helper">
        Only open a backup from a trusted source. Existing projects stay intact. Restored readings are
        historical and devices are disconnected.
      </p>
      <ErrorLine text={error} />
      <footer>
        <button className="secondary" disabled={busy} onClick={close}>
          Cancel
        </button>
        <button className="primary" onClick={restore} disabled={!source || busy}>
          {busy ? <Spin /> : <Archive />}
          {busy ? "Verifying backup…" : "Restore copy"}
        </button>
      </footer>
    </Modal>
  )
}

export function DeviceDialog({
  close,
  projects,
  restore,
}: {
  close: () => void
  projects: number
  restore: () => void
}) {
  return (
    <Modal
      title="Storage & privacy"
      description={projects === 1 ? "1 project in this browser" : projects + " projects in this browser"}
      close={close}
      className="guide"
    >
      <ol className="steps">
        <li>
          <b>Photos stay on this device.</b> TwinSpace downloads its reconstruction engine on demand
          (about 49 MB). Your browser processes the images locally.
        </li>
        <li>
          <b>Use this browser to reopen projects.</b> Photos, twins and manual readings stay in this
          browser profile. Anyone with access to the profile can view them.
        </li>
        <li>
          <b>Export important work.</b> Use Export → Project backup before clearing site storage. Private
          browsing or low disk space can cause projects to disappear.
        </li>
      </ol>
      <div className="tip">
        <LockKeyhole />
        No account is required. Automatic device readings and account sync are available in the
        self-hosted edition.
      </div>
      <button className="optionLine restoreLink" onClick={restore}>
        <Archive />
        <span>
          <b>Restore a backup</b>
          <small>Add a .twinspace project to this browser</small>
        </span>
        <ChevronRight />
      </button>
      <footer>
        <a className="textButton" target="_blank" rel="noreferrer" href="/engine/licenses.txt">
          Engine licenses
        </a>
        <button className="primary" onClick={close}>
          Done
        </button>
      </footer>
    </Modal>
  )
}

export function AccountDialog({
  registration,
  resumeUpload,
  username,
  close,
  reload,
  hasProjects,
}: {
  registration: boolean
  resumeUpload: boolean
  username: string | null
  close: () => void
  reload: () => Promise<void>
  hasProjects: boolean
}) {
  const [action, setAction] = useState<"login" | "register">(
    registration && !resumeUpload ? "register" : "login",
  )
  const [name, setName] = useState("")
  const [password, setPassword] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [sessionMessage, setSessionMessage] = useState("")
  async function revokeOthers() {
    if (busy || !confirm("Sign out all other browsers? Projects stay on the server.")) return
    setBusy(true)
    setError("")
    setSessionMessage("")
    try {
      const { removed } = await api.revokeSessions()
      setSessionMessage(
        removed === 0
          ? "No other active sessions."
          : removed === 1
            ? "Signed out one other session."
            : "Signed out " + removed + " other sessions.",
      )
    } catch (e) {
      setError(niceError(e))
    } finally {
      setBusy(false)
    }
  }
  const register = action === "register"
  const submit = async () => {
    setBusy(true)
    setError("")
    try {
      if (username) await api.logout()
      else await api.login(action, name, password)
      await reload()
    } catch (e) {
      setError(niceError(e))
      setBusy(false)
    }
  }
  if (username)
    return (
      <Modal
        title="Your workspace"
        close={close}
        locked={busy}
        description={"Signed in as " + username + " on this server."}
      >
        <div className="tip">
          <LockKeyhole />
          Your twins remain in your account after signing out.
        </div>
        <button type="button" className="optionLine restoreLink" onClick={revokeOthers} disabled={busy}>
          <LockKeyhole />
          <span>
            <b>Sign out other sessions</b>
            <small>Keep this browser signed in. Device keys stay active.</small>
          </span>
          <ChevronRight />
        </button>
        {sessionMessage && (
          <p role="status" className="helper">
            {sessionMessage}
          </p>
        )}
        <ErrorLine text={error} />
        <footer>
          <button className="secondary" disabled={busy} onClick={close}>
            Close
          </button>
          <button className="primary" disabled={busy} onClick={submit}>
            {busy ? <Spin /> : <LogOut />}Sign out
          </button>
        </footer>
      </Modal>
    )
  return (
    <Modal
      title={register ? "Save your workspace" : "Sign in to TwinSpace"}
      description={
        resumeUpload
          ? "This site requires an account to build a twin. Sign in to continue with your selected photos."
          : registration
            ? "Guest projects are linked to this browser. Use an account to reopen them on other devices connected to this server."
            : "Use your existing account. Contact your site administrator to request access."
      }
      close={close}
      locked={busy}
      className="accountModal"
    >
      {registration && (
        <div className="toggle">
          <button
            aria-pressed={register}
            onClick={() => {
              setAction("register")
              setError("")
            }}
          >
            Create account
          </button>
          <button
            aria-pressed={!register}
            onClick={() => {
              setAction("login")
              setError("")
            }}
          >
            Sign in
          </button>
        </div>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
      >
        <label>
          Username
          <input
            autoComplete="username"
            value={name}
            placeholder="Your username"
            required
            data-focus
            minLength={3}
            maxLength={32}
            pattern="[a-zA-Z0-9][a-zA-Z0-9_.\-]{2,31}"
            title="3–32 letters, numbers, dots, underscores or hyphens. Start with a letter or number."
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <label>
          Password
          <input
            autoComplete={register ? "new-password" : "current-password"}
            type="password"
            placeholder="At least 10 characters"
            minLength={10}
            maxLength={128}
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        {register ? (
          <p className="helper">Save your password somewhere safe. This server has no email reset.</p>
        ) : (
          hasProjects && (
            <p className="helper">Your guest projects will be moved into the account you sign in to.</p>
          )
        )}
        <ErrorLine text={error} />
        <footer>
          <button className="secondary" type="button" onClick={close} disabled={busy}>
            Cancel
          </button>
          <button className="primary" disabled={busy}>
            {busy ? <Spin /> : register ? <UserPlus /> : <LogIn />}
            {register ? "Create account" : "Sign in"}
          </button>
        </footer>
      </form>
    </Modal>
  )
}

export function Guide({
  close,
  practice,
  upload,
}: {
  close: () => void
  practice: () => void
  upload: () => void
}) {
  const [section, setSection] = useState<"photos" | "tools">("photos")
  return (
    <Modal title="Studio guide" close={close} className="guide">
      <div className="toggle">
        <button aria-pressed={section === "photos"} onClick={() => setSection("photos")}>
          <Camera />
          Taking photos
        </button>
        <button aria-pressed={section === "tools"} onClick={() => setSection("tools")}>
          <Move3d />
          Viewer controls
        </button>
      </div>
      {section === "photos" ? (
        <>
          <div className="guidePhotos">
            {[1, 2, 3].map((n) => (
              <figure key={n}>
                <img alt={"Practice view " + n} src={"/samples/foundry/practice/0" + n + ".jpg"} />
                <figcaption>{n}</figcaption>
              </figure>
            ))}
          </div>
          <ol className="steps">
            <li>
              <b>Move around the space.</b> Take 12–40 clear photos from different positions. Keep
              roughly 70% of each view in the next one. For interiors, move along walls and through
              doorways.
            </li>
            <li>
              <b>Keep the camera consistent.</b> Use the same lens, avoid digital zoom and shoot in even
              light. Glass, reflections, repeated patterns and moving equipment can confuse matching.
            </li>
            <li>
              <b>Cover the details.</b> Capture corners, façades and accessible elevated views. Include a
              known length for scale. Only photograph places you have permission to access.
            </li>
          </ol>
          <button className="optionLine" onClick={practice}>
            <Images />
            <span>
              <b>Try a practice build</b>
              <small>24 rendered photos of Northline Works</small>
            </span>
            <ChevronRight />
          </button>
        </>
      ) : (
        <>
          <div className="shortcuts">
            {[
              ["Orbit", "Drag or use arrow keys"],
              ["Pan", "Right-drag or two fingers"],
              ["Zoom", "Scroll, pinch or + / –"],
              ["Recenter", "Double-click a surface"],
              ["Fit model", "F"],
              ["Walk inside or on campus", "W, then WASD to move"],
              ["Look around", "Drag or use the arrow keys in Walk"],
              ["Floor plan or campus map", "M while walking"],
              ["Enter or exit a campus room", "F at a door or inside"],
              ["Jog", "Hold Shift while walking"],
              ["Switch camera", "C while walking"],
              ["Saved views", "V"],
              ["Previous / next view", "[ or ]"],
              ["Measure", "M, then pick two points"],
              ["Area", "A, pick corners, then Enter"],
              ["Undo a corner", "Backspace"],
              ["Add a pin", "P, then pick a surface"],
              ["Operations", "Assets, work orders and reports"],
              ["Exit a tool", "Escape"],
            ].map(([label, hint]) => (
              <div key={label}>
                <b>{label}</b>
                <span>{hint}</span>
              </div>
            ))}
          </div>
          <div className="tip">
            <ScanLine />
            Geometry and dimensions are estimates. Verify critical measurements on site. A photo cannot
            establish hidden structure.
          </div>
        </>
      )}
      <footer>
        <button className="secondary" onClick={close}>
          Close
        </button>
        <button className="primary" onClick={upload}>
          Create a twin
          <ArrowRight />
        </button>
      </footer>
    </Modal>
  )
}

export function Rename({
  twin,
  save,
  close,
}: {
  twin: Twin
  save: (change: Change) => Promise<void>
  close: () => void
}) {
  const [name, setName] = useState(twin.name)
  const [category, setCategory] = useState(twin.category)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  return (
    <Modal title="Edit project" close={close} locked={busy}>
      <form
        onSubmit={async (e) => {
          e.preventDefault()
          setBusy(true)
          try {
            await save({ name: name.trim(), category })
            close()
          } catch (e) {
            setError(niceError(e))
            setBusy(false)
          }
        }}
      >
        <label>
          Twin name
          <input
            required
            maxLength={80}
            value={name}
            data-focus
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <label>
          Space type
          <select value={category} onChange={(e) => setCategory(e.target.value as Category)}>
            {categories.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <ErrorLine text={error} />
        <footer>
          <button className="secondary" type="button" onClick={close}>
            Cancel
          </button>
          <button disabled={busy || !name.trim()} className="primary">
            {busy ? <Spin /> : <Check />}Save changes
          </button>
        </footer>
      </form>
    </Modal>
  )
}

export function Confirm({
  title,
  message,
  close,
  action,
  button,
  reset = false,
}: {
  title: string
  message: string
  close: () => void
  action: () => Promise<void>
  button: string
  reset?: boolean
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  return (
    <Modal title={title} description={message} close={close} locked={busy} className="confirm">
      <ErrorLine text={error} />
      <footer>
        <button className="secondary" onClick={close} disabled={busy}>
          Cancel
        </button>
        <button
          className={reset ? "primary" : "danger"}
          disabled={busy}
          onClick={async () => {
            setBusy(true)
            try {
              await action()
              close()
            } catch (e) {
              setError(niceError(e))
              setBusy(false)
            }
          }}
        >
          {busy ? <Spin /> : reset ? <RotateCcw /> : <Trash2 />}
          {button}
        </button>
      </footer>
    </Modal>
  )
}

export function Empty({ message, action }: { message: string; action: () => void }) {
  return (
    <div className="emptyPane">
      <CircleHelp />
      <h2>Workspace unavailable</h2>
      <p>{message}</p>
      <button className="primary" onClick={action}>
        Reconnect
      </button>
    </div>
  )
}
