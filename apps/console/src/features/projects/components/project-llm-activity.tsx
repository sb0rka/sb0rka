import { useId, useMemo, useState } from "react"
import { Check, ChevronDown } from "lucide-react"
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@sb0rka/ui"
import { useTranslation } from "react-i18next"
import { getResolvedLanguage } from "@/lib/i18n"
import { useProjectSecretCategories, useSecrets } from "../hooks"
import { useDailyLlmUsage } from "../telemetry"
import styles from "./project-activity.module.css"

const USAGE_COLUMNS = ["request_count", "input_tokens", "cached_tokens", "output_tokens", "total_tokens"] as const

export function ProjectLlmActivity({
  projectId,
  date,
  dateLabel,
  onViewLastActiveDay,
}: {
  projectId: string
  date: string
  dateLabel: string
  onViewLastActiveDay?: () => void
}) {
  const { t } = useTranslation()
  const headingId = useId()
  const locale = getResolvedLanguage()
  const [hasOpenedKeys, setHasOpenedKeys] = useState(false)
  const [key, setKey] = useState<{ id: string; name: string }>()
  const secrets = useSecrets(projectId)
  const secretIds = useMemo(
    () => (secrets.data?.secrets ?? []).map((secret) => secret.public_id),
    [secrets.data],
  )
  const categories = useProjectSecretCategories(projectId, secretIds, hasOpenedKeys)
  const keys = (secrets.data?.secrets ?? [])
    .filter((secret) => categories.categoryById.get(secret.public_id) === "llm")
    .sort((a, b) => a.name.localeCompare(b.name, locale))
  const usage = useDailyLlmUsage(projectId, date, key?.id)
  const models = [...(usage.data?.models ?? [])].sort((a, b) =>
    b.total.total_tokens - a.total.total_tokens ||
    b.total.request_count - a.total.request_count ||
    a.name.localeCompare(b.name, locale),
  )
  const number = new Intl.NumberFormat(locale)
  const isLoadingUsage = usage.isPending
  const isLoadingKeys = secrets.isPending || categories.isClassifying
  const keyError = secrets.isError || categories.hasError

  return (
    <section className="mt-4 border-t border-border pt-4" aria-labelledby={headingId}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 id={headingId} className="text-sm font-semibold">{t("projectActivity.usageTitle", { date: dateLabel })}</h3>
          <p className="mt-1 text-xs text-muted-foreground">{t("projectActivity.usageDescription")}</p>
        </div>
        <DropdownMenu onOpenChange={(open) => { if (open) setHasOpenedKeys(true) }}>
          <DropdownMenuTrigger asChild>
            <Button
              variant="outline"
              type="button"
              size="sm"
              className="min-w-0 max-w-full gap-2"
              aria-label={t("projectActivity.keyFilter", { name: key?.name ?? t("projectActivity.allKeys") })}
            >
              <span className="truncate">{key?.name ?? t("projectActivity.allKeys")}</span>
              <ChevronDown className="size-3.5 shrink-0" aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="max-h-64 max-w-[min(20rem,calc(100vw-2rem))] overflow-y-auto">
            <DropdownMenuItem onSelect={() => setKey(undefined)} className="justify-between gap-4">
              {t("projectActivity.allKeys")}
              {!key && <Check className="size-4 shrink-0" aria-label={t("projectActivity.selectedKey")} />}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            {keys.map((secret) => (
              <DropdownMenuItem
                key={secret.public_id}
                className="justify-between gap-4"
                onSelect={() => setKey({ id: secret.public_id, name: secret.name })}
              >
                <span className="break-all">{secret.name}</span>
                {key?.id === secret.public_id && <Check className="size-4 shrink-0" aria-label={t("projectActivity.selectedKey")} />}
              </DropdownMenuItem>
            ))}
            {isLoadingKeys && <p role="status" className="px-2 py-1.5 text-xs text-muted-foreground">{t("projectActivity.loadingKeys")}</p>}
            {keyError && (
              <DropdownMenuItem onSelect={(event) => {
                event.preventDefault()
                if (secrets.isError) void secrets.refetch()
                categories.refetchFailed()
              }}>
                {t("projectActivity.retryKeys")}
              </DropdownMenuItem>
            )}
            {!isLoadingKeys && !keyError && keys.length === 0 && (
              <p className="px-2 py-1.5 text-xs text-muted-foreground">{t("projectActivity.noKeys")}</p>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <p className="sr-only" role="status">
        {isLoadingUsage && t("projectActivity.usageLoading")}
      </p>
      {isLoadingUsage || models.length > 0 ? (
        <table className={styles.models} role="table" aria-labelledby={headingId} aria-busy={isLoadingUsage}>
          <thead role="rowgroup">
            <tr role="row">
              <th role="columnheader" scope="col">{t("projectActivity.model")}</th>
              {USAGE_COLUMNS.map((column) => <th role="columnheader" scope="col" key={column}>{t(`projectActivity.columns.${column}`)}</th>)}
            </tr>
          </thead>
          <tbody role="rowgroup">
            {isLoadingUsage ? (
              <tr aria-hidden="true">
                <th scope="row">
                  <span className="inline-block h-3 w-32 max-w-full rounded bg-muted align-middle motion-safe:animate-pulse" />
                </th>
                {USAGE_COLUMNS.map((column) => (
                  <td key={column}>
                    <span className={styles.mobileColumn}>{t(`projectActivity.columns.${column}`)}</span>
                    <span className="inline-block h-3 w-8 self-center rounded bg-muted align-middle motion-safe:animate-pulse" />
                  </td>
                ))}
              </tr>
            ) : models.map((model) => (
              <tr key={model.model_id} role="row">
                <th role="rowheader" scope="row">{model.name || model.slug}</th>
                {USAGE_COLUMNS.map((column) => (
                  <td key={column} role="cell">
                    <span className={styles.mobileColumn} aria-hidden="true">{t(`projectActivity.columns.${column}`)}</span>
                    {number.format(model.total[column])}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div className="mt-3 flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
          <p role="status">
            {t(usage.isError ? "projectActivity.usageError" : "projectActivity.usageEmpty")}
          </p>
          {usage.isError && (
            <Button type="button" size="sm" variant="outline" onClick={() => void usage.refetch()}>
              {t("projectActivity.retry")}
            </Button>
          )}
          {usage.isSuccess && !key && onViewLastActiveDay && (
            <Button type="button" size="sm" variant="outline" onClick={onViewLastActiveDay}>
              {t("projectActivity.viewLastActiveDay")}
            </Button>
          )}
        </div>
      )}
    </section>
  )
}
