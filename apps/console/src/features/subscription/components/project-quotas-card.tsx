import type { ReactNode } from "react"
import { ChevronDown } from "lucide-react"
import { useTranslation } from "react-i18next"
import { Button, Card, cn, Tooltip, TooltipContent, TooltipTrigger } from "@sb0rka/ui"
import { Badge } from "@/components/ui/badge"
import type { ProjectQuotaView } from "../hooks"
import {
  formatQuotaPair,
  formatQuotaValue,
  localizedDescription,
  localizedName,
  shortQuotaName,
  toggleSummaryRows,
  windowLabelKey,
  withCredits,
  type QuotaRowView,
} from "../quota-format"

function QuotaSummary({ rows }: { rows: QuotaRowView[] }) {
  const { t, i18n } = useTranslation()
  const credits = t("subscription.credits")
  if (rows.length === 0) return null

  return (
    <span className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
      {rows.map((row) => {
        const unit = row.usage?.unit || row.definition.unit
        const name = shortQuotaName(row, i18n.language, t)
        const full = localizedName(row.definition, i18n.language)
        const description = localizedDescription(row.definition, i18n.language)
        const window = windowLabelKey(row.definition.window)
        const limit = withCredits(formatQuotaValue(row.effective, unit), unit, credits)
        const used =
          row.usage?.status === "available" && row.usage.used != null
            ? withCredits(formatQuotaPair(row.usage.used, row.effective, unit).used, unit, credits)
            : t("common.notAvailable")
        const entitled =
          row.entitled > 0
            ? t("subscription.bonus", {
                value: withCredits(formatQuotaValue(row.entitled, unit), unit, credits),
              })
            : null
        return (
          <Tooltip key={row.code}>
            <TooltipTrigger asChild>
              <span
                className={cn(
                  "inline-flex items-baseline gap-1 text-sm max-md:max-w-full max-md:flex-wrap max-md:[overflow-wrap:anywhere]",
                  row.nearLimit ? "text-[#c75a48]" : "text-foreground",
                )}
              >
                <span className={cn(!row.nearLimit && "text-muted-foreground")}>{name}</span>
                <span className="tabular-nums">
                  {t("subscription.usageOf", { used, limit })}
                </span>
                {window ? (
                  <span className={cn(!row.nearLimit && "text-muted-foreground")}>
                    {t(`subscription.windowShort.${window}`)}
                  </span>
                ) : null}
                {entitled ? (
                  <span className={cn(!row.nearLimit && "text-muted-foreground")}>{entitled}</span>
                ) : null}
              </span>
            </TooltipTrigger>
            <TooltipContent>
              <p>{full}</p>
              {description ? <p className="text-muted-foreground">{description}</p> : null}
            </TooltipContent>
          </Tooltip>
        )
      })}
    </span>
  )
}

export function ProjectQuotasCard({
  view,
  selected,
  isInline,
  inlineUsage,
  onSelect,
}: {
  view: ProjectQuotaView
  selected: boolean
  isInline: boolean
  inlineUsage?: ReactNode
  onSelect: () => void
}) {
  const { t, i18n } = useTranslation()
  const usageId = isInline ? `project-plan-usage-${view.project.public_id}` : "project-plan-usage"
  const planName = view.loading
    ? t("common.loading")
    : view.plan
      ? localizedName(view.plan, i18n.language)
      : view.planError
        ? t("subscription.planError")
        : t("common.notAvailable")

  return (
    <Card
      id={`subscription-project-${view.project.public_id}`}
      className={cn(
        "w-full scroll-mt-[var(--mobile-content-top)] md:scroll-mt-4",
        !isInline && selected && "ring-2 ring-ring",
      )}
    >
      <button
        type="button"
        role={isInline ? undefined : "option"}
        aria-selected={isInline ? undefined : selected}
        aria-expanded={isInline ? selected : undefined}
        aria-controls={usageId}
        className={cn(
          "flex w-full cursor-pointer flex-col gap-2 px-6 py-5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          isInline && "rounded-lg focus-visible:ring-inset",
        )}
        onClick={onSelect}
      >
        <span className="flex min-w-0 items-center justify-between gap-3">
          <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <span
              className={cn(
                "min-w-0 text-lg font-semibold",
                isInline ? "[overflow-wrap:anywhere]" : "truncate",
              )}
            >
              {view.project.name}
            </span>
            {!view.project.is_active ? (
              <Badge variant="inactive" className="text-sm">
                {t("subscription.projectInactive")}
              </Badge>
            ) : null}
          </span>
          <span
            className={cn(
              "shrink-0 text-right text-sm text-muted-foreground",
              isInline && "flex max-w-[45%] items-center gap-2 [overflow-wrap:anywhere]",
            )}
          >
            <span className={isInline ? "min-w-0" : undefined}>{planName}</span>
            {isInline ? (
              <ChevronDown
                aria-hidden="true"
                className={cn(
                  "size-4 shrink-0 motion-safe:transition-transform motion-safe:duration-200 motion-safe:ease-out",
                  selected && "rotate-180",
                )}
              />
            ) : null}
          </span>
        </span>
        {!view.loading && !(isInline && selected) ? (
          <QuotaSummary rows={toggleSummaryRows(view.rows)} />
        ) : null}
      </button>
      {view.planError && !view.loading ? (
        <div className="px-6 pb-5">
          <Button type="button" variant="outline" onClick={view.refetchPlan}>
            {t("subscription.retry")}
          </Button>
        </div>
      ) : null}
      {isInline ? (
        <div id={usageId} hidden={!selected} className="border-t border-border">
          {inlineUsage}
        </div>
      ) : null}
    </Card>
  )
}
