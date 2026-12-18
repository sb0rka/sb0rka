import { useEffect, useRef, useState, type ReactNode, type UIEvent } from "react"
import { cn } from "@sb0rka/ui"

type ModelsTableFrameProps = {
  layout: "fill" | "auto"
  className?: string
  children: ReactNode
}

// Keep scroll state outside the row components so a reveal doesn't re-render every model.
export function ModelsTableFrame({ layout, className, children }: ModelsTableFrameProps) {
  const [hidden, setHidden] = useState(false)
  const anchor = useRef(0)

  useEffect(() => {
    if (layout !== "fill") return
    // The mobile and desktop viewports have independent scroll positions.
    const desktop = window.matchMedia("(min-width: 768px)")
    const reset = () => {
      anchor.current = 0
      setHidden(false)
    }
    desktop.addEventListener("change", reset)
    return () => desktop.removeEventListener("change", reset)
  }, [layout])

  if (layout === "auto") {
    return <div className={cn("flex min-w-0 flex-col", className)}>{children}</div>
  }

  function handleScroll(event: UIEvent<HTMLDivElement>) {
    const viewport = event.target
    if (!(viewport instanceof HTMLElement) || viewport.closest("[data-models-header]")) return
    const limit = viewport.scrollHeight - viewport.clientHeight
    const top = Math.max(0, Math.min(viewport.scrollTop, limit))

    if (hidden) {
      // Growing the viewport can clamp scrollTop at the bottom without a direction change.
      anchor.current = Math.min(limit, Math.max(anchor.current, top))
      if (top > 2 && anchor.current - top < 6) return
    } else {
      anchor.current = Math.min(anchor.current, top)
      if (top - anchor.current < 16) return
      if (document.activeElement?.matches("[data-models-header] :focus-visible")) {
        anchor.current = top
        return
      }
      // A short list would snap back to the top as soon as the header disappeared.
      const headerHeight = viewport.getBoundingClientRect().top - event.currentTarget.getBoundingClientRect().top
      if (limit <= headerHeight + 2) return
    }
    anchor.current = top
    setHidden(!hidden)
  }

  return (
    <div
      className={cn("flex h-0 min-h-0 flex-1 flex-col", hidden && "[--models-header-row:0fr]", className)}
      onScrollCapture={handleScroll}
      onFocusCapture={(event) => {
        if (hidden && event.target.closest("[data-models-header]")) setHidden(false)
      }}
    >
      {children}
    </div>
  )
}

export function ModelsTableHeader({ children }: { children: ReactNode }) {
  return (
    <div
      data-models-header
      className="grid min-w-0 shrink-0 grid-rows-[var(--models-header-row,1fr)] transition-[grid-template-rows] duration-200 ease-out motion-reduce:transition-none"
    >
      <div className="min-h-0 min-w-0 overflow-clip">{children}</div>
    </div>
  )
}
