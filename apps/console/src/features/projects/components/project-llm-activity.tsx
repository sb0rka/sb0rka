import { useId, useMemo, useRef, useState } from "react"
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

const USAGE_COLUMNS = ["request_count", "input_tokens", "output_tokens", "total_tokens"] as const

export type LlmKey = { id: string; name: string }

export function ProjectLlmActivity({
  projectId,
  date,
  selectedKey: key,
  onKeyChange,
}: {
  projectId: string
  date: string
  selectedKey?: LlmKey
  onKeyChange: (key: LlmKey | undefined) => void
}) {
  const { t } = useTranslation()
  const headingId = useId()
  const locale = getResolvedLanguage()
  const [hasOpenedKeys, setHasOpenedKeys] = useState(false)
  const keyTrigger = useRef<HTMLButtonElement>(null)
  const keyLabel = key?.name ?? t("projectActivity.allKeys")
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

  function emptyMessage() {
    if (usage.isError) return t("projectActivity.usageError")
    return key ? t("projectActivity.usageEmptyForKey") : t("projectActivity.usageEmpty")
  }

  return (
    <section className="mt-3" aria-labelledby={headingId}>
      <div className="flex flex-wrap items-center justify-between gap-1">
        <h4 id={headingId} className="text-sm font-medium">{t("projectActivity.usageTitle")}</h4>
        <DropdownMenu onOpenChange={(open) => { if (open) setHasOpenedKeys(true) }}>
          <DropdownMenuTrigger asChild>
            <Button
              ref={keyTrigger}
              variant="outline"
              type="button"
              size="sm"
              className="ml-auto h-7 min-w-0 max-w-[min(100%,10rem)] gap-1 px-2"
              aria-label={t("projectActivity.keyFilter", { name: keyLabel })}
              title={key?.name}
            >
              {key ? (
                <span className="flex min-w-0">
                  <span className="truncate">{keyLabel.slice(0, -4)}</span>
                  <span className="shrink-0">{keyLabel.slice(-4)}</span>
                </span>
              ) : keyLabel}
              <ChevronDown className="size-3 shrink-0" aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="max-h-64 max-w-[min(20rem,calc(100vw-2rem))] overflow-y-auto">
            <DropdownMenuItem onSelect={() => onKeyChange(undefined)} className="justify-between gap-4">
              {t("projectActivity.allKeys")}
              {!key && <Check className="size-4 shrink-0" aria-label={t("projectActivity.selectedKey")} />}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            {keys.map((secret) => (
              <DropdownMenuItem
                key={secret.public_id}
                className="justify-between gap-4"
                onSelect={() => onKeyChange({ id: secret.public_id, name: secret.name })}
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
          {models.length > 0 && (
            <tfoot role="rowgroup">
              <tr role="row">
                <th role="rowheader" scope="row">{t("projectActivity.total")}</th>
                {USAGE_COLUMNS.map((column) => (
                  <td key={column} role="cell">
                    <span className={styles.mobileColumn} aria-hidden="true">{t(`projectActivity.columns.${column}`)}</span>
                    {number.format(models.reduce((sum, model) => sum + model.total[column], 0))}
                  </td>
                ))}
              </tr>
            </tfoot>
          )}
        </table>
      ) : (
        <div className="mt-3 flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
          <p role="status">{emptyMessage()}</p>
          {usage.isSuccess && key && (
            <Button
              type="button"
              variant="link"
              className="h-auto p-0 underline"
              onClick={() => {
                onKeyChange(undefined)
                keyTrigger.current?.focus()
              }}
            >
              {t("projectActivity.showAllKeys")}
            </Button>
          )}
          {usage.isError && (
            <Button type="button" size="sm" variant="outline" onClick={() => void usage.refetch()}>
              {t("projectActivity.retry")}
            </Button>
          )}
        </div>
      )}
    </section>
  )
}
