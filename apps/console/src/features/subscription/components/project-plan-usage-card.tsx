import { motion, useReducedMotion } from "framer-motion"
import { useTranslation } from "react-i18next"
import { Badge, Button, Card, cn } from "@sb0rka/ui"
import { useProjectQuotaPeaks, type ProjectQuotaView } from "../hooks"
import {
  applyTelemetryPeak,
  formatQuotaPair,
  formatQuotaValue,
  localizedDescription,
  localizedName,
  quotaTableBand,
  shortQuotaName,
  usageTableRows,
  usesTelemetryPeak,
  windowLabelKey,
  withCredits,
  type QuotaRowView,
} from "../quota-format"

function usageLabel(
  row: QuotaRowView,
  credits: string,
  t: (key: string, options?: Record<string, unknown>) => string,
): string {
  const unit = row.usage?.unit || row.definition.unit
  const limit = withCredits(formatQuotaValue(row.effective, unit), unit, credits)
  const status = row.usage?.status
  if (status === "unavailable") return t("common.notAvailable")
  if (status === "unsupported") return t("subscription.notMeasured")
  if (status === "available" && row.usage?.used != null) {
    const pair = formatQuotaPair(row.usage.used, row.effective, unit)
    return t("subscription.usageOf", {
      used: withCredits(pair.used, unit, credits),
      limit: withCredits(pair.limit, unit, credits),
    })
  }
  return t("subscription.limit", { value: limit })
}

function UsageDial({ ratio, nearLimit }: { ratio: number | null; nearLimit: boolean }) {
  const value = ratio == null ? 0 : Math.min(1, Math.max(0, ratio))
  const radius = 7
  const circumference = 2 * Math.PI * radius
  const filled = circumference * value
  const tone = nearLimit ? "text-[#c75a48]" : "text-emerald-500"

  return (
    <svg viewBox="0 0 20 20" className="size-5 shrink-0" aria-hidden>
      <circle
        cx="10"
        cy="10"
        r={radius}
        fill="none"
        strokeWidth="2.5"
        className="stroke-muted-foreground/30"
      />
      {value > 0 ? (
        <circle
          cx="10"
          cy="10"
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeDasharray={`${filled} ${circumference - filled}`}
          transform="rotate(-90 10 10)"
          className={tone}
        />
      ) : null}
    </svg>
  )
}

function UsageMeterRow({
  row,
  separated,
  isInline,
}: {
  row: QuotaRowView
  separated: boolean
  isInline: boolean
}) {
  const { t, i18n } = useTranslation()
  const credits = t("subscription.credits")
  const name = isInline && quotaTableBand(row.code) === "tail"
    ? shortQuotaName(row, i18n.language, t, "quotaLabel")
    : localizedName(row.definition, i18n.language)
  const description = localizedDescription(row.definition, i18n.language)
  const label = usageLabel(row, credits, t)
  const showPeak =
    usesTelemetryPeak(row) && row.usage?.status === "available" && row.usage.used != null

  return (
    <div
      className={cn(
        "flex items-center gap-3 border-t border-border px-6 py-2 first:border-t-0",
        separated && "mt-1",
      )}
    >
      <UsageDial ratio={row.ratio} nearLimit={row.nearLimit} />
      <span className="min-w-0 flex-1 break-words text-sm" title={description}>
        {name}
      </span>
      <span
        className={cn(
          "flex shrink-0 items-baseline gap-2",
          isInline && "max-w-[50%] flex-wrap justify-end gap-y-0 text-right [overflow-wrap:anywhere]",
        )}
      >
        <span
          className={cn(
            "text-sm tabular-nums",
            row.nearLimit ? "text-[#c75a48]" : "text-foreground",
          )}
        >
          {label}
        </span>
        {showPeak ? (
          <span className="text-sm text-muted-foreground">{t("subscription.peak24h")}</span>
        ) : null}
      </span>
    </div>
  )
}

export function ProjectPlanUsageCard({
  view,
  isInline = false,
}: {
  view: ProjectQuotaView
  isInline?: boolean
}) {
  const { t } = useTranslation()
  const reduceMotion = useReducedMotion()
  const peaksQuery = useProjectQuotaPeaks(view.project.public_id)
  const rows = usageTableRows(view.rows).map((row) => applyTelemetryPeak(row, peaksQuery.data))
  const showCycle = rows.some((row) => windowLabelKey(row.definition.window) === "month")
  const upgradeButton = (
    <span className="relative inline-flex shrink-0">
      <Button type="button" variant="outline" disabled>
        {t("subscription.upgradeLimits")}
        <span className="sr-only">, {t("subscription.soon")}</span>
      </Button>
      <Badge variant="inactive" className="pointer-events-none absolute -right-2 -top-2 px-1.5">
        {t("subscription.soon")}
      </Badge>
    </span>
  )

  const usage = view.loading ? (
    <div className={cn("px-6 pb-5", isInline && "pt-5")} aria-busy="true">
      <div
        className={cn("h-16 animate-pulse rounded-md bg-muted", isInline && "motion-reduce:animate-none")}
      />
    </div>
  ) : (
    <div className={cn(!isInline && "border-t border-border")}>
      {view.quotasError ? (
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4">
          <p className="text-sm text-destructive">{t("subscription.quotasError")}</p>
          <Button type="button" variant="outline" onClick={view.refetchQuotas}>
            {t("subscription.retry")}
          </Button>
        </div>
      ) : rows.length === 0 ? (
        <p className="px-6 py-4 text-sm text-muted-foreground">{t("subscription.noQuotas")}</p>
      ) : (
        <>
          {view.usageError ? (
            <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-3">
              <p className="text-sm text-muted-foreground">{t("subscription.usageError")}</p>
              <Button type="button" variant="ghost" size="sm" onClick={view.refetchUsage}>
                {t("subscription.retry")}
              </Button>
            </div>
          ) : null}
          {rows.map((row, index) => (
            <UsageMeterRow
              key={row.code}
              row={row}
              separated={index > 0 && quotaTableBand(row.code) !== quotaTableBand(rows[index - 1].code)}
              isInline={isInline}
            />
          ))}
        </>
      )}
    </div>
  )

  if (isInline) {
    // Give the card its final height before the page scrolls to it.
    return (
      <motion.div
        initial={reduceMotion ? false : { opacity: 0.5 }}
        animate={{ opacity: 1 }}
        transition={{ duration: reduceMotion ? 0 : 0.2, ease: "easeOut" }}
      >
        {usage}
        <div className="flex justify-end border-t border-border px-6 py-4">
          {upgradeButton}
        </div>
      </motion.div>
    )
  }

  return (
    <Card
      id="project-plan-usage"
      className="w-full min-w-0 flex-1 scroll-mt-4 md:sticky md:top-4 md:w-auto md:min-w-[min(100%,36rem)]"
    >
      <div className="flex items-center justify-between gap-3 px-6 py-5">
        <div className="min-w-0">
          <h3 className="truncate text-lg font-semibold text-foreground">{view.project.name}</h3>
          {showCycle ? (
            <p className="text-sm text-muted-foreground">{t("subscription.billingCycle")}</p>
          ) : null}
        </div>
        {upgradeButton}
      </div>
      {usage}
    </Card>
  )
}
