import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from "react"
import { Button, Tooltip, TooltipContent, TooltipTrigger } from "@sb0rka/ui"
import { useTranslation } from "react-i18next"
import { getResolvedLanguage } from "@/lib/i18n"
import { useResourceActivity } from "../telemetry"
import { ProjectLlmActivity, type LlmKey } from "./project-llm-activity"
import { SegmentedFilter } from "./segmented-filter"
import styles from "./project-activity.module.css"

const DAY_MS = 86_400_000
const DAYS = 365
const METRICS = ["all", "llm", "secret"] as const
type Metric = typeof METRICS[number]
type Counts = Record<Metric, number>
const EMPTY_COUNTS: Counts = { all: 0, llm: 0, secret: 0 }

function utcDate(timestamp: number) {
  return new Date(timestamp).toISOString().slice(0, 10)
}

function useUtcToday() {
  const [today, setToday] = useState(() => utcDate(Date.now()))

  useEffect(() => {
    const nextMidnight = Date.parse(today) + DAY_MS
    const timer = window.setTimeout(() => setToday(utcDate(Date.now())), nextMidnight - Date.now())
    return () => window.clearTimeout(timer)
  }, [today])

  return today
}

function makeCalendar(today: string) {
  const start = Date.parse(today) - (DAYS - 1) * DAY_MS
  const offset = (new Date(start).getUTCDay() + 6) % 7
  return Array.from({ length: DAYS }, (_, index) => {
    const timestamp = start + index * DAY_MS
    return {
      date: utcDate(timestamp),
      timestamp,
      week: Math.floor((offset + index) / 7),
      weekday: (offset + index) % 7,
    }
  })
}

export function ProjectActivity({ projectId }: { projectId: string }) {
  const { t } = useTranslation()
  const locale = getResolvedLanguage()
  const titleId = useId()
  const today = useUtcToday()
  const days = useMemo(() => makeCalendar(today), [today])
  const report = useResourceActivity(projectId, { from: days[0].date, to: today })
  const [metric, setMetric] = useState<Metric>("all")
  const [llmKey, setLlmKey] = useState<LlmKey>()
  const [selectedDate, setSelectedDate] = useState<string>()
  const [focusedDate, setFocusedDate] = useState<string>()
  const calendarRef = useRef<HTMLDivElement>(null)

  const { countsByDate, totals } = useMemo(() => {
    const byDate = new Map<string, Counts>()
    const totals = { ...EMPTY_COUNTS }
    for (const group of report.data?.groups ?? []) {
      for (const { date, count } of group.days ?? []) {
        const counts = byDate.get(date) ?? { ...EMPTY_COUNTS }
        counts.all += count
        totals.all += count
        if (group.kind === "llm" || group.kind === "secret") {
          counts[group.kind] += count
          totals[group.kind] += count
        }
        byDate.set(date, counts)
      }
    }
    return { countsByDate: byDate, totals }
  }, [report.data])

  const numbers = new Intl.NumberFormat(locale)
  const dates = new Intl.DateTimeFormat(locale, { dateStyle: "long", timeZone: "UTC" })
  const months = new Intl.DateTimeFormat(locale, { month: "short", timeZone: "UTC" })
  const weekdays = new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" })
  const weeks = days[days.length - 1].week + 1
  const monthStarts = days.filter(({ date }) => date.endsWith("-01"))
  if (!monthStarts.length || monthStarts[0].week >= 2) monthStarts.unshift(days[0])

  const activeDate = selectedDate && selectedDate >= days[0].date ? selectedDate : today
  const tabStop = focusedDate && focusedDate >= days[0].date ? focusedDate : activeDate
  const activeCounts = countsByDate.get(activeDate) ?? EMPTY_COUNTS
  const isEmpty = !!report.data && activeCounts[metric] === 0
  const lastActiveDay = useMemo(() => {
    if (!isEmpty) return
    for (let index = days.length - 1; index >= 0; index--) {
      const day = days[index]
      if ((countsByDate.get(day.date)?.[metric] ?? 0) > 0) return day
    }
  }, [countsByDate, days, isEmpty, metric])
  const values = days.map(({ date }) => countsByDate.get(date)?.[metric] ?? 0)
  const max = Math.max(...values)
  const showCalendar = report.isPending || !!report.data
  const showLlmUsage = metric !== "secret" && !report.isPending && (!report.data || activeCounts.llm > 0)

  useLayoutEffect(() => {
    const calendar = calendarRef.current
    if (calendar) calendar.scrollLeft = calendar.scrollWidth
  }, [showCalendar])

  function formatDestination(date: string) {
    const year = date.slice(0, 4)
    if (!today.startsWith(year) || !activeDate.startsWith(year)) return dates.format(Date.parse(date))
    return new Intl.DateTimeFormat(locale, { month: "long", day: "numeric", timeZone: "UTC" }).format(Date.parse(date))
  }

  function describeCounts(date: string, visibleMetrics: readonly Metric[]) {
    const counts = countsByDate.get(date) ?? EMPTY_COUNTS
    return visibleMetrics
      .map((kind) => t(`projectActivity.dayCounts.${kind}`, {
        count: counts[kind],
        value: numbers.format(counts[kind]),
      }))
      .join(" · ")
  }

  function focusDay(date: string) {
    const button = calendarRef.current?.querySelector<HTMLButtonElement>(`[data-date="${date}"]`)
    button?.focus({ preventScroll: true })
    button?.scrollIntoView({ block: "nearest", inline: "nearest" })
  }

  function selectDay(date: string) {
    setSelectedDate(date === today ? undefined : date)
  }

  function moveFocus(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const destinations: Record<string, number> = {
      ArrowUp: index - 1,
      ArrowDown: index + 1,
      ArrowLeft: index - 7,
      ArrowRight: index + 7,
      Home: 0,
      End: days.length - 1,
    }
    if (!Object.hasOwn(destinations, event.key)) return
    event.preventDefault()
    const destination = destinations[event.key]
    if (destination < 0 || destination >= days.length) return
    if (event.key === "ArrowUp" && days[index].weekday === 0) return
    if (event.key === "ArrowDown" && days[index].weekday === 6) return
    focusDay(days[destination].date)
  }

  return (
    <section aria-labelledby={titleId} className={styles.activity}>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div>
          <h2 id={titleId} className="text-base font-semibold">{t("projectActivity.title")}</h2>
          <p className="text-xs text-muted-foreground">{t("projectActivity.period")}</p>
        </div>
        <SegmentedFilter
          label={t("projectActivity.metricLabel")}
          value={metric}
          onChange={setMetric}
          options={METRICS.map((value) => ({
            value,
            label: t(`projectActivity.metrics.${value}`),
            count: report.data ? numbers.format(totals[value]) : "—",
          }))}
        />
      </div>

      {showCalendar ? (
        <>
          <div className={styles.scroller} ref={calendarRef}>
            <div
              role="group"
              aria-label={t("projectActivity.calendarLabel")}
              aria-busy={report.isPending}
              className={`${styles.calendar} motion-safe:aria-busy:animate-pulse`}
              style={{ "--weeks": weeks } as CSSProperties}
            >
              {monthStarts.map(({ date, timestamp, week }) => (
                <span key={date} aria-hidden="true" className={styles.month} style={{ gridColumn: week + 2 }}>
                  {months.format(timestamp)}
                </span>
              ))}
              {[0, 2, 4].map((weekday) => (
                <span key={weekday} aria-hidden="true" className={styles.weekday} style={{ gridRow: weekday + 2 }}>
                  {weekdays.format(Date.UTC(2024, 0, 1 + weekday))}
                </span>
              ))}
              {days.map(({ date, timestamp, week, weekday }, index) => {
                const position = { gridColumn: week + 2, gridRow: weekday + 2 }
                if (report.isPending) {
                  return (
                    <span
                      key={date}
                      aria-hidden="true"
                      className={`${styles.day} pointer-events-none`}
                      data-level="0"
                      style={position}
                    />
                  )
                }
                const value = values[index]
                const level = value ? Math.min(4, Math.ceil(4 * Math.log1p(value) / Math.log1p(max))) : 0
                const dateLabel = dates.format(timestamp)
                const counts = describeCounts(date, metric === "all" ? METRICS : [metric])
                return (
                  <Tooltip key={date} delayDuration={80} disableHoverableContent>
                    <TooltipTrigger asChild>
                      <button
                        type="button"
                        data-date={date}
                        data-level={level}
                        tabIndex={date === tabStop ? 0 : -1}
                        aria-pressed={date === activeDate}
                        aria-current={date === today ? "date" : undefined}
                        aria-label={`${dateLabel}. ${counts}`}
                        className={styles.day}
                        style={position}
                        onFocus={() => setFocusedDate(date)}
                        onBlur={() => setFocusedDate(undefined)}
                        onKeyDown={(event) => moveFocus(event, index)}
                        onClick={() => selectDay(date)}
                      />
                    </TooltipTrigger>
                    <TooltipContent sideOffset={6} collisionPadding={8} className="pointer-events-none text-xs tabular-nums motion-reduce:animate-none">
                      <span className="block font-medium">{dateLabel}</span>
                      {counts}
                    </TooltipContent>
                  </Tooltip>
                )
              })}
            </div>
          </div>
          <div className="flex justify-end text-xs text-muted-foreground">
            {report.isPending && <span role="status" className="sr-only">{t("projectActivity.loading")}</span>}
            <div className={styles.legend} aria-hidden="true">
              {t("projectActivity.less")}
              {[0, 1, 2, 3, 4].map((level) => <span key={level} data-level={level} />)}
              {t("projectActivity.more")}
            </div>
          </div>
        </>
      ) : (
        <div className="flex min-h-36 flex-wrap items-center gap-3 text-sm text-muted-foreground">
          <p role="status">{t("projectActivity.loadError")}</p>
          <Button type="button" size="sm" variant="outline" onClick={() => void report.refetch()}>
            {t("projectActivity.retry")}
          </Button>
        </div>
      )}
      {(report.data || metric !== "secret") && (
        <div className="mt-4 space-y-1 border-t border-border pt-4" aria-live="polite" aria-atomic="true">
          <h3 className="text-base font-semibold">{dates.format(Date.parse(activeDate))}</h3>
          {isEmpty ? (
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 text-sm text-muted-foreground">
              <p>{lastActiveDay ? t(`projectActivity.emptyDay.${metric}`) : t(`projectActivity.emptyPeriod.${metric}`)}</p>
              {lastActiveDay && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setLlmKey(undefined)
                    selectDay(lastActiveDay.date)
                    focusDay(lastActiveDay.date)
                  }}
                >
                  {t("projectActivity.viewDate", { date: formatDestination(lastActiveDay.date) })}
                </Button>
              )}
            </div>
          ) : report.data && (
            <p className="text-[0.8125rem] tabular-nums text-muted-foreground">
              {describeCounts(activeDate, metric === "all" ? ["llm", "secret"] : [metric])}
            </p>
          )}
        </div>
      )}
      {showLlmUsage && (
        <ProjectLlmActivity
          projectId={projectId}
          date={activeDate}
          selectedKey={llmKey}
          onKeyChange={setLlmKey}
        />
      )}
    </section>
  )
}
