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
  infoLabel: string
  detailsTitle: React.ReactNode
  details: React.ReactNode
  docsHref?: string
  docsLabel?: React.ReactNode
}

function AlphaInfoButton({ infoLabel, className }: { infoLabel: string; className?: string }) {
  return (
    <DialogTrigger asChild>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={infoLabel}
        title={infoLabel}
        className={cn(
          "shrink-0 rounded-full text-[var(--alpha-toast-foreground)] hover:bg-black/10 hover:text-[var(--alpha-toast-foreground)] dark:hover:bg-white/15 focus-visible:ring-2 focus-visible:ring-ring",
          className,
        )}
      >
        <Info className="size-4" aria-hidden />
      </Button>
    </DialogTrigger>
  )
}

function AlphaToast({
  title,
  description,
  actionLabel,
  onAction,
  infoLabel,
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
        "flex gap-[6px] items-center justify-between overflow-hidden rounded-lg border border-[var(--alpha-toast-border)] bg-[var(--alpha-toast-bg)] p-4 shadow-lg max-md:flex-col max-md:items-stretch max-md:gap-2 max-md:px-3 max-md:py-2",
        className,
      )}
      {...props}
    >
      <Dialog>
        <div className="flex min-w-0 flex-1 flex-col gap-1.5 text-[13px] text-[var(--alpha-toast-foreground)] max-md:[overflow-wrap:anywhere]">
          <div className="flex min-w-0 items-center gap-1.5">
            <AlphaInfoButton infoLabel={infoLabel} className="size-6 max-md:hidden" />
            <p id={titleId} className="min-w-0 font-medium leading-4">
              {title}
            </p>
          </div>
          <p id={descriptionId} className="font-normal leading-5 opacity-90 md:pl-[30px]">
            {description}
          </p>
        </div>
        <div className="flex shrink-0 items-center justify-between gap-2 md:justify-end">
          <AlphaInfoButton infoLabel={infoLabel} className="size-6 md:hidden" />
          <Button
            type="button"
            onClick={onAction}
            className={cn(
              "h-6 shrink-0 items-center justify-center whitespace-nowrap rounded-sm bg-primary px-2 text-xs font-normal text-primary-foreground hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
              "max-md:ml-auto max-md:h-9",
            )}
          >
            {actionLabel}
          </Button>
        </div>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="pr-10 text-lg">{detailsTitle}</DialogTitle>
            <DialogDescription>{details}</DialogDescription>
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
