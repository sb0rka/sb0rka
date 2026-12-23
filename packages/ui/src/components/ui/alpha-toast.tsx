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
            <div className="w-full min-w-0 leading-5">
              <div className="pointer-events-none relative z-10 float-right ml-2 flex h-full items-end [shape-outside:inset(calc(100%-1.5rem)_0_0)] max-md:[shape-outside:inset(calc(100%-2.25rem)_0_0)]">
                <Button
                  type="button"
                  onClick={onAction}
                  className="pointer-events-auto h-6 w-auto rounded-sm px-2 text-xs font-normal shadow max-md:h-9"
                >
                  {actionLabel}
                </Button>
              </div>
              <p id={descriptionId} className="pointer-events-none font-normal leading-5 opacity-90">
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
