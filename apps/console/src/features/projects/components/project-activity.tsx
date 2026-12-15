import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from "react"
import { Button } from "@sb0rka/ui"
import { useTranslation } from "react-i18next"
import { getResolvedLanguage } from "@/lib/i18n"
import { useResourceActivity } from "../telemetry"
import { ProjectLlmActivity } from "./project-llm-activity"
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
  const [selectedDate, setSelectedDate] = useState<string>()
  const [focusedDate, setFocusedDate] = useState<string>()
  const [hoveredDate, setHoveredDate] = useState<string>()
  const calendarRef = useRef<HTMLDivElement>(null)

  const countsByDate = useMemo(() => {
    const byDate = new Map<string, Counts>()
    for (const group of report.data?.groups ?? []) {
      for (const { date, count } of group.days ?? []) {
        const counts = byDate.get(date) ?? { ...EMPTY_COUNTS }
        counts.all += count
        if (group.kind === "llm" || group.kind === "secret") counts[group.kind] += count
        byDate.set(date, counts)
      }
    }
    return byDate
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
  const previewDate = hoveredDate && hoveredDate >= days[0].date ? hoveredDate : tabStop
  const lastLlmDate = useMemo(() => {
    for (let index = days.length - 1; index >= 0; index--) {
      const { date } = days[index]
      if ((countsByDate.get(date)?.llm ?? 0) > 0) return date
    }
  }, [countsByDate, days])
  const values = days.map(({ date }) => countsByDate.get(date)?.[metric] ?? 0)
  const max = Math.max(...values)
  const showCalendar = report.isPending || !!report.data

  useLayoutEffect(() => {
    const calendar = calendarRef.current
    if (calendar) calendar.scrollLeft = calendar.scrollWidth
  }, [showCalendar])

  function describeCounts(date: string) {
    const counts = countsByDate.get(date) ?? EMPTY_COUNTS
    const visibleMetrics = metric === "all" ? METRICS : [metric]
    return visibleMetrics
      .map((kind) => t(`projectActivity.dayCounts.${kind}`, {
        count: counts[kind],
        value: numbers.format(counts[kind]),
      }))
      .join(" · ")
  }

  function focusDay(date: string) {
    const button = calendarRef.current?.querySelector<HTMLButtonElement>(`[data-date="${date}"]`)
    setHoveredDate(undefined)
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
        <fieldset className={styles.metrics}>
          <legend className="sr-only">{t("projectActivity.metricLabel")}</legend>
          {METRICS.map((value) => (
            <label key={value} className={styles.metric}>
              <input
                type="radio"
                name={titleId}
                value={value}
                className="sr-only"
                checked={metric === value}
                onChange={() => setMetric(value)}
              />
              <span>{t(`projectActivity.metrics.${value}`)}</span>
            </label>
          ))}
        </fieldset>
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
              onMouseLeave={() => setHoveredDate(undefined)}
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
                const label = `${dates.format(timestamp)}. ${describeCounts(date)}`
                return (
                  <button
                    type="button"
                    key={date}
                    data-date={date}
                    data-level={level}
                    tabIndex={date === tabStop ? 0 : -1}
                    aria-pressed={date === activeDate}
                    aria-current={date === today ? "date" : undefined}
                    aria-label={label}
                    title={label}
                    className={styles.day}
                    style={position}
                    onMouseEnter={() => setHoveredDate(date)}
                    onFocus={() => setFocusedDate(date)}
                    onBlur={() => setFocusedDate(undefined)}
                    onKeyDown={(event) => moveFocus(event, index)}
                    onClick={() => selectDay(date)}
                  />
                )
              })}
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-xs text-muted-foreground">
            {report.isPending ? (
              <p role="status" className="h-3 w-80 max-w-full rounded bg-muted motion-safe:animate-pulse">
                <span className="sr-only">{t("projectActivity.loading")}</span>
              </p>
            ) : (
              <p className="tabular-nums">
                <span className="font-medium text-foreground">{dates.format(Date.parse(previewDate))}</span>
                {" · "}{describeCounts(previewDate)}
              </p>
            )}
            <div className={`${styles.legend} ml-auto`} aria-hidden="true">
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
      {metric !== "secret" && (
        <ProjectLlmActivity
          projectId={projectId}
          date={activeDate}
          dateLabel={dates.format(Date.parse(activeDate))}
          onViewLastActiveDay={lastLlmDate && lastLlmDate !== activeDate ? () => {
            selectDay(lastLlmDate)
            focusDay(lastLlmDate)
          } : undefined}
        />
      )}
    </section>
  )
}
