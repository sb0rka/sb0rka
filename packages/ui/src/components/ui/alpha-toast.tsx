import * as React from "react"
import { Info } from "lucide-react"
import { Button } from "./button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "./dialog"
import { cn } from "../../lib/utils"

export interface AlphaToastProps extends Omit<React.HTMLAttributes<HTMLDivElement>, "title"> {
  title: React.ReactNode
  description: React.ReactNode
  actionLabel: React.ReactNode
  onAction: () => void
  detailsLabel: React.ReactNode
  detailsTitle: React.ReactNode
  details: React.ReactNode
  docsHref?: string
  docsLabel?: React.ReactNode
}

function DetailsText({ details }: { details: React.ReactNode }) {
  if (typeof details !== "string") return details
  const paragraphs = details
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean)
  if (paragraphs.length < 2) return details
  return paragraphs.map((paragraph, index) => (
    <span key={index} className={index === 0 ? "block" : "mt-3 block"}>
      {paragraph}
    </span>
  ))
}

function ToastDescriptionWithAction({
  descriptionId,
  description,
  detailsLabel,
  actionLabel,
  onAction,
}: {
  descriptionId: string
  description: React.ReactNode
  detailsLabel: React.ReactNode
  actionLabel: React.ReactNode
  onAction: () => void
}) {
  const wrapRef = React.useRef<HTMLDivElement>(null)
  const strutRef = React.useRef<HTMLDivElement>(null)
  const actionRef = React.useRef<HTMLDivElement>(null)
  const textRef = React.useRef<HTMLParagraphElement>(null)

  React.useLayoutEffect(() => {
    const wrap = wrapRef.current
    const strut = strutRef.current
    const action = actionRef.current
    const text = textRef.current
    if (!wrap || !strut || !action || !text) return

    let syncing = false

    const sync = () => {
      if (syncing) return
      syncing = true
      try {
        const buttonHeight = action.getBoundingClientRect().height
        // Measure the copy at full width first: a short strut would wrap early
        // lines around the button and could oscillate between two heights.
        strut.style.height = "10000px"
        let textHeight = text.getBoundingClientRect().height

        for (let i = 0; i < 6; i += 1) {
          strut.style.height = `${Math.max(0, textHeight - buttonHeight)}px`
          const wrappedHeight = text.getBoundingClientRect().height
          if (wrappedHeight <= textHeight + 0.5) {
            strut.style.height = `${Math.max(0, wrappedHeight - buttonHeight)}px`
            break
          }
          textHeight = wrappedHeight
        }
      } finally {
        syncing = false
      }
    }

    sync()

    const observer = new ResizeObserver(() => {
      sync()
    })
    observer.observe(wrap)
    observer.observe(action)

    let cancelled = false
    void document.fonts?.ready.then(() => {
      if (!cancelled) sync()
    })

    return () => {
      cancelled = true
      observer.disconnect()
    }
  }, [actionLabel, description, detailsLabel])

  return (
    <div
      ref={wrapRef}
      className="w-full min-w-0 leading-5"
      style={{ display: "flow-root" }}
    >
      <div
        ref={strutRef}
        aria-hidden
        className="pointer-events-none"
        style={{ float: "right", width: 0 }}
      />
      <div
        ref={actionRef}
        className="pointer-events-none relative z-10 ml-2"
        style={{ float: "right", clear: "right" }}
      >
        <Button
          type="button"
          onClick={onAction}
          className="pointer-events-auto h-6 w-auto rounded-sm px-2 text-xs font-normal shadow max-md:h-9"
        >
          {actionLabel}
        </Button>
      </div>
      <p
        ref={textRef}
        id={descriptionId}
        className="pointer-events-none font-normal leading-5 opacity-90"
      >
        {description}{" "}
        <DialogTrigger asChild>
          <button
            type="button"
            className="pointer-events-auto inline font-normal underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {detailsLabel}
          </button>
        </DialogTrigger>
      </p>
    </div>
  )
}

function AlphaToast({
  title,
  description,
  actionLabel,
  onAction,
  detailsLabel,
  detailsTitle,
  details,
  docsHref,
  docsLabel,
  className,
  ...props
}: AlphaToastProps) {
  const uid = React.useId()
  const titleId = `${uid}-title`
  const descriptionId = `${uid}-description`

  return (
    <div
      role="region"
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      className={cn(
        "flex flex-col gap-1.5 overflow-hidden rounded-lg border border-[var(--alpha-toast-border)] bg-[var(--alpha-toast-bg)] p-4 shadow-lg max-md:px-3 max-md:py-2",
        className,
      )}
      {...props}
    >
      <Dialog>
        <div className="flex min-w-0 flex-col gap-1.5 text-[13px] text-[var(--alpha-toast-foreground)] max-md:[overflow-wrap:anywhere]">
          <div className="flex min-w-0 items-center gap-1.5">
            <span className="inline-flex size-6 shrink-0 items-center justify-center" aria-hidden>
              <Info className="size-4" />
            </span>
            <p id={titleId} className="min-w-0 font-medium leading-4">
              {title}
            </p>
          </div>
          <div className="flex pl-[30px]">
            <ToastDescriptionWithAction
              descriptionId={descriptionId}
              description={description}
              detailsLabel={detailsLabel}
              actionLabel={actionLabel}
              onAction={onAction}
            />
          </div>
        </div>
        <DialogContent className="z-[110] max-w-md" overlayClassName="z-[110]">
          <DialogHeader>
            <DialogTitle className="pr-10 text-lg">{detailsTitle}</DialogTitle>
            <DialogDescription>
              <DetailsText details={details} />
            </DialogDescription>
          </DialogHeader>
          {docsHref && docsLabel && (
            <div className="px-6 pb-6">
              <a
                href={docsHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex text-sm text-foreground underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {docsLabel}
              </a>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}

export { AlphaToast }
