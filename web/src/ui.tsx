import { useEffect, useRef, type ReactNode, type ButtonHTMLAttributes } from "react"
import { AlertCircle, LoaderCircle, X } from "lucide-react"

interface ModalProps {
  title: string
  description?: string
  close: () => void
  className?: string
  children: ReactNode
  locked?: boolean
}
export function Modal({
  title,
  description,
  close,
  children,
  className = "",
  locked = false,
}: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const outside = useRef(false)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    dialog.querySelector<HTMLElement>("[data-focus]")?.focus()
    return () => dialog.close()
  }, [])
  return (
    <dialog
      className={"modal " + className}
      aria-label={title}
      ref={ref}
      onPointerDown={(e) => {
        outside.current = e.target === ref.current
      }}
      onClick={(e) => {
        if (!locked && outside.current && e.target === ref.current) close()
      }}
      onCancel={(e) => {
        e.preventDefault()
        if (!locked) close()
      }}
    >
      <section className="modalInner">
        <header className="modalHeading">
          <div>
            <h2>{title}</h2>
            {description && <p>{description}</p>}
          </div>
          <Icon label="Close" onClick={close} disabled={locked}>
            <X />
          </Icon>
        </header>
        {children}
      </section>
    </dialog>
  )
}
export function Icon({
  label,
  active,
  children,
  className = "",
  type = "button",
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; active?: boolean }) {
  return (
    <button
      className={"iconButton " + (active ? "active " : "") + className}
      title={label}
      aria-label={label}
      aria-pressed={active}
      type={type}
      {...rest}
    >
      {children}
    </button>
  )
}
export function ErrorLine({ text }: { text: string }) {
  return text ? (
    <p className="errorLine" role="alert">
      <AlertCircle />
      {text}
    </p>
  ) : null
}
export function Spin() {
  return <LoaderCircle className="spin" aria-hidden />
}

export function useDismiss(ref: React.RefObject<HTMLElement | null>, open: boolean, close: () => void) {
  useEffect(() => {
    if (!open) return
    const press = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.querySelector("dialog[open]")) close()
    }
    const click = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node) && !(e.target as HTMLElement)?.closest("dialog"))
        close()
    }
    document.addEventListener("keydown", press)
    document.addEventListener("pointerdown", click)
    return () => {
      document.removeEventListener("keydown", press)
      document.removeEventListener("pointerdown", click)
    }
  }, [open, ref, close])
}
