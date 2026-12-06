import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react"
import { createPortal } from "react-dom"
import { CheckCircle2, CircleAlert, CircleX } from "lucide-react"
import { cn } from "../lib/utils"
import { CloseButton } from "./ui/close-button"
import { useA11yLabels } from "./a11y-labels"

const SUCCESS_DURATION_MS = 10_000
const WARNING_DURATION_MS = 15_000
const POINTER_LEAVE_DURATION_MS = 10_000
const STACK_OFFSET_PX = 8
const STACK_MAX_LAYERS = 2
const STUCK_EPSILON_PX = 0.5
const Z_FLOATING = 100

type StuckEdge = "top" | "bottom" | null

function useToastAnchor(viewportRef: RefObject<HTMLDivElement | null>) {
  useLayoutEffect(() => {
    const viewport = viewportRef.current
    if (!viewport) return

    let anchor: HTMLElement | null = null
    const updateOffset = () => {
      const bounds = anchor?.getBoundingClientRect()
      if (bounds && bounds.height > 0) {
        viewport.style.setProperty("--toast-anchor-bottom", `${bounds.bottom}px`)
      } else {
        viewport.style.removeProperty("--toast-anchor-bottom")
      }
    }
    const resizeObserver = new ResizeObserver(updateOffset)
    const findAnchor = () => {
      if (anchor?.isConnected) return
      resizeObserver.disconnect()
      anchor = document.querySelector<HTMLElement>("[data-toast-anchor]")
      if (anchor) resizeObserver.observe(anchor, { box: "border-box" })
      updateOffset()
    }

    // Routes can replace the toolbar while a toast is still visible.
    const mutationObserver = new MutationObserver(findAnchor)
    mutationObserver.observe(document.body, { childList: true, subtree: true })
    findAnchor()
    return () => {
      mutationObserver.disconnect()
      resizeObserver.disconnect()
    }
  }, [viewportRef])
}

function useStackedToasts(
  containerRef: RefObject<HTMLDivElement | null>,
  count: number,
) {
  useLayoutEffect(() => {
    const container = containerRef.current
    if (!container) return

    let frame = 0

    const update = () => {
      frame = 0
      const items = Array.from(container.children) as HTMLElement[]
      const total = items.length
      const viewHeight = container.clientHeight
      const scrollTop = container.scrollTop
      const css = getComputedStyle(container)
      const gap = parseFloat(css.rowGap) || 0

      let cursor = parseFloat(css.paddingTop) || 0
      const natural = items.map((el) => {
        const top = cursor - scrollTop
        cursor += el.offsetHeight + gap
        return { top, bottom: top + el.offsetHeight }
      })

      const states = natural.map(({ top, bottom }, index): StuckEdge => {
        const topThreshold = Math.min(index, STACK_MAX_LAYERS) * STACK_OFFSET_PX
        const bottomThreshold =
          Math.min(total - 1 - index, STACK_MAX_LAYERS) * STACK_OFFSET_PX

        if (top <= topThreshold + STUCK_EPSILON_PX) return "top"
        if (bottom >= viewHeight - bottomThreshold - STUCK_EPSILON_PX) {
          return "bottom"
        }
        return null
      })

      const frontTop = states.lastIndexOf("top")
      const frontBottom = states.indexOf("bottom")
      const topLayers = Math.min(Math.max(frontTop, 0), STACK_MAX_LAYERS)
      const bottomLayers =
        frontBottom === -1
          ? 0
          : Math.min(total - 1 - frontBottom, STACK_MAX_LAYERS)

      items.forEach((el, index) => {
        const edge = states[index]

        let topPx = Math.min(index, STACK_MAX_LAYERS) * STACK_OFFSET_PX
        let bottomPx =
          Math.min(total - 1 - index, STACK_MAX_LAYERS) * STACK_OFFSET_PX
        let z = Z_FLOATING
        let depth = -1

        if (edge === "top") {
          depth = frontTop - index
          topPx = Math.max(topLayers - depth, 0) * STACK_OFFSET_PX
          z = index
        } else if (edge === "bottom") {
          depth = index - frontBottom
          bottomPx = Math.max(bottomLayers - depth, 0) * STACK_OFFSET_PX
          z = total - index
        }

        el.style.top = `${topPx}px`
        el.style.bottom = `${bottomPx}px`
        el.style.zIndex = String(z)

        if (edge) {
          el.dataset.stuck = edge
          el.dataset.depth = String(Math.min(depth, 2))
        } else {
          delete el.dataset.stuck
          delete el.dataset.depth
        }
      })
    }

    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update)
    }

    update()
    container.addEventListener("scroll", schedule, { passive: true })
    const resizeObserver = new ResizeObserver(schedule)
    resizeObserver.observe(container)

    return () => {
      container.removeEventListener("scroll", schedule)
      resizeObserver.disconnect()
      if (frame) cancelAnimationFrame(frame)
    }
  }, [containerRef, count])
}

type ToastType = "success" | "error" | "warning"

interface ToastItem {
  id: number
  type: ToastType
  message: string
}

interface ToastContextValue {
  showSuccess: (message: string) => void
  showError: (message: string) => void
  showWarning: (message: string) => void
}

const ToastContext = createContext<ToastContextValue | null>(null)
const PinnedToastContext = createContext<HTMLElement | null>(null)

export function ToastProvider({ children }: { children: ReactNode }) {
  const { dismissToast } = useA11yLabels()
  const [toasts, setToasts] = useState<ToastItem[]>([])
  const idRef = useRef(0)
  const viewportRef = useRef<HTMLDivElement | null>(null)
  const containerRef = useRef<HTMLDivElement | null>(null)
  useToastAnchor(viewportRef)
  useStackedToasts(containerRef, toasts.length)
  const timeoutsRef = useRef<Map<number, ReturnType<typeof setTimeout>>>(
    new Map(),
  )
  const autoCloseIdsRef = useRef<Set<number>>(new Set())
  const [pinnedToast, setPinnedToast] = useState<HTMLDivElement | null>(null)

  const dismiss = useCallback((id: number) => {
    const timeout = timeoutsRef.current.get(id)
    if (timeout) {
      clearTimeout(timeout)
      timeoutsRef.current.delete(id)
    }
    autoCloseIdsRef.current.delete(id)
    setToasts((prev) => prev.filter((toast) => toast.id !== id))
  }, [])

  const scheduleClose = useCallback(
    (id: number, delayMs: number) => {
      const existing = timeoutsRef.current.get(id)
      if (existing) clearTimeout(existing)
      timeoutsRef.current.set(
        id,
        setTimeout(() => dismiss(id), delayMs),
      )
    },
    [dismiss],
  )

  const pauseClose = useCallback((id: number) => {
    if (!autoCloseIdsRef.current.has(id)) return
    const existing = timeoutsRef.current.get(id)
    if (!existing) return
    clearTimeout(existing)
    timeoutsRef.current.delete(id)
  }, [])

  const resumeClose = useCallback(
    (id: number) => {
      if (!autoCloseIdsRef.current.has(id)) return
      scheduleClose(id, POINTER_LEAVE_DURATION_MS)
    },
    [scheduleClose],
  )

  const show = useCallback(
    (type: ToastType, message: string, durationMs: number | null) => {
      const id = idRef.current++
      setToasts((prev) => [...prev, { id, type, message }])
      if (durationMs == null) return
      autoCloseIdsRef.current.add(id)
      scheduleClose(id, durationMs)
    },
    [scheduleClose],
  )

  const showSuccess = useCallback(
    (message: string) => show("success", message, SUCCESS_DURATION_MS),
    [show],
  )
  const showError = useCallback(
    (message: string) => show("error", message, null),
    [show],
  )
  const showWarning = useCallback(
    (message: string) => show("warning", message, WARNING_DURATION_MS),
    [show],
  )

  const value = useMemo(
    () => ({ showSuccess, showError, showWarning }),
    [showSuccess, showError, showWarning],
  )

  return (
    <ToastContext.Provider value={value}>
      <PinnedToastContext.Provider value={pinnedToast}>
        {children}
        <div
          ref={viewportRef}
          className={cn(
            "pointer-events-none fixed z-[100] flex flex-col gap-2",
            "inset-x-4 top-[calc(var(--toast-anchor-bottom,env(safe-area-inset-top,0px))+8px)]",
            "max-h-[calc(100dvh-var(--toast-anchor-bottom,env(safe-area-inset-top,0px))-8px-5.75rem-env(safe-area-inset-bottom,0px))]",
            "md:inset-x-auto md:top-auto md:bottom-[10px] md:right-[10px] md:w-full md:max-w-[400px]",
            "md:max-h-[calc(100dvh-var(--app-header-height)-env(safe-area-inset-top,0px)-1.25rem)]",
          )}
        >
          {toasts.length > 0 && (
            <div
              ref={containerRef}
              aria-live="polite"
              className={cn(
                "flex min-h-0 w-full flex-auto flex-col items-center gap-2 self-center max-md:max-w-[400px] md:pointer-events-auto md:max-h-[35dvh]",
                "overflow-y-auto overscroll-contain [scrollbar-width:none] max-md:-my-1 max-md:py-1",
              )}
            >
              {toasts.map((toast) => (
                <div
                  key={toast.id}
                  role="status"
                  onPointerEnter={() => pauseClose(toast.id)}
                  onPointerLeave={() => resumeClose(toast.id)}
                  className={cn(
                    "pointer-events-auto flex w-fit max-w-full shrink-0 items-center gap-2 md:sticky md:w-full md:gap-3 md:overflow-hidden",
                    "rounded-lg border border-border bg-card pl-3 pr-1 text-card-foreground shadow-lg md:p-4",
                    "md:data-[stuck=top]:origin-top md:data-[stuck=bottom]:origin-bottom",
                    "md:data-[depth=1]:[scale:97%] md:data-[depth=2]:[scale:90%]",
                  )}
                >
                  {toast.type === "success" && (
                    <CheckCircle2
                      className="mt-0.5 size-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                      aria-hidden
                    />
                  )}
                  {toast.type === "error" && (
                    <CircleX
                      className="mt-0.5 size-4 shrink-0 text-destructive"
                      aria-hidden
                    />
                  )}
                  {toast.type === "warning" && (
                    <CircleAlert
                      className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400"
                      aria-hidden
                    />
                  )}
                  <p className="min-w-0 flex-1 text-[13px] font-medium leading-5 max-md:py-1 max-md:[overflow-wrap:anywhere]">
                    {toast.message}
                  </p>
                  <CloseButton
                    className="max-md:relative max-md:grid max-md:size-9 max-md:shrink-0 max-md:place-items-center max-md:before:absolute max-md:before:-inset-1"
                    onClick={() => dismiss(toast.id)}
                    aria-label={dismissToast}
                  />
                </div>
              ))}
            </div>
          )}
          <div
            ref={setPinnedToast}
            className="pointer-events-auto w-full shrink-0 self-center empty:hidden max-md:max-w-[400px]"
          />
        </div>
      </PinnedToastContext.Provider>
    </ToastContext.Provider>
  )
}

export function useToast() {
  const ctx = useContext(ToastContext)
  if (!ctx) {
    throw new Error("useToast must be used within ToastProvider")
  }
  return ctx
}

export function ToastPinned({ children }: { children: ReactNode }) {
  const pinnedToast = useContext(PinnedToastContext)

  return pinnedToast ? createPortal(children, pinnedToast) : null
}
