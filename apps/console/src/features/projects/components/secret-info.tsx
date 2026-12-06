import { useId, useState } from "react"
import { useTranslation } from "react-i18next"
import { Button, Textarea, cn, useToast } from "@sb0rka/ui"
import { formatDateTime } from "@/lib/format-date"
import type { SecretResponse } from "../api"
import { useUpdateSecretMetadata } from "../hooks"
import { getErrorMessage, normalizeSecretDescription } from "./secret-detail-helpers"

export function SecretInfo({
  projectId,
  secret,
  layout = "compact",
  autoGrowOnMobile = false,
}: {
  projectId: string
  secret: SecretResponse
  layout?: "compact" | "generic"
  autoGrowOnMobile?: boolean
}) {
  const { t } = useTranslation()
  const { showSuccess, showError } = useToast()
  const updateMetadata = useUpdateSecretMetadata(projectId, secret.public_id)
  const [descriptionDraft, setDescriptionDraft] = useState<string | null>(null)
  const descriptionLabelId = useId()
  const savedDescription = normalizeSecretDescription(secret.description)
  const description = descriptionDraft ?? savedDescription
  const isGeneric = layout === "generic"
  const creator = [secret.created_by_subject_kind, secret.created_by_subject_id]
    .filter(Boolean)
    .join(" ")

  async function saveDescription() {
    if (descriptionDraft === null || updateMetadata.isPending) {
      return
    }
    if (descriptionDraft === savedDescription) {
      setDescriptionDraft(null)
      return
    }

    try {
      await updateMetadata.mutateAsync({ description: descriptionDraft })
      setDescriptionDraft(null)
      showSuccess(t("secrets.updateDescriptionSuccess"))
    } catch (error) {
      showError(getErrorMessage(error, t("secrets.updateDescriptionError")))
    }
  }

  const creatorField = <InfoField label={t("secrets.createdBy")} value={creator || "—"} truncate />
  const dates = [
    {
      label: t("common.labels.createdAt"),
      value: formatDateTime(secret.created_at),
      genericClassName: "sm:col-start-1",
    },
    {
      label: t("common.labels.updatedAt"),
      value: formatDateTime(secret.updated_at),
      compactClassName: "xl:col-start-3 xl:row-start-2",
    },
    {
      label: t("secrets.scheduledDestroyAt"),
      value: secret.scheduled_destroy_at
        ? formatDateTime(secret.scheduled_destroy_at)
        : t("secrets.destroyNotScheduled"),
      compactClassName: "xl:col-start-2 xl:row-start-2",
    },
  ]

  return (
    <div className={cn(
      "grid px-4 py-4 sm:p-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]",
      isGeneric && "max-w-6xl gap-4 lg:gap-6",
    )}>
      <div className={cn(
        "min-w-0",
        isGeneric ? "max-w-md lg:flex lg:flex-col" : "lg:pr-6",
        autoGrowOnMobile && "max-md:grid max-md:grid-cols-[minmax(0,1fr)]",
      )}>
        <label htmlFor={descriptionLabelId} className="block text-sm font-medium text-foreground">
          {t("secrets.secretDescription")}
        </label>
        <Textarea
          id={descriptionLabelId}
          rows={isGeneric ? 1 : 3}
          placeholder={t("secrets.addDescription")}
          value={description}
          readOnly={updateMetadata.isPending}
          aria-busy={updateMetadata.isPending}
          onChange={(event) => setDescriptionDraft(event.target.value)}
          onBlur={() => void saveDescription()}
          className={cn(
            "mt-2 resize-y",
            isGeneric && "min-h-0 py-2.5 lg:grow",
            autoGrowOnMobile && "max-md:col-start-1 max-md:row-start-2 max-md:resize-none max-md:self-stretch",
          )}
        />
        {/* The hidden copy sizes the shared grid row and counts trailing blank lines. */}
        {autoGrowOnMobile ? (
          <div
            aria-hidden="true"
            className="pointer-events-none invisible col-start-1 row-start-2 mt-2 whitespace-pre-wrap break-words border border-transparent px-3 py-2.5 text-base md:hidden"
          >
            {description}{" "}
          </div>
        ) : null}
      </div>

      <div className="min-w-0">
        <dl className={cn(
          "grid grid-cols-2 content-start gap-4",
          isGeneric
            ? "sm:grid-cols-3"
            : "mt-4 border-t border-border pt-4 lg:mt-0 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0 xl:grid-cols-[minmax(0,0.8fr)_minmax(0,1fr)_minmax(0,1.2fr)]",
        )}>
          {isGeneric && creatorField}
          <InfoField label={t("secrets.payloadKind")} value={secret.payload_kind || "—"} />
          {!isGeneric && creatorField}
          {dates.map(({ label, value, genericClassName, compactClassName }) => (
            <InfoField
              key={label}
              label={label}
              value={value}
              className={isGeneric ? cn("hidden sm:block", genericClassName) : compactClassName}
            />
          ))}
        </dl>

        {isGeneric && (
          <table className="mt-3 w-full text-sm sm:hidden">
            <tbody className="divide-y divide-border">
              {dates.map(({ label, value }) => (
                <tr key={label}>
                  <th scope="row" className="py-2 pr-3 text-left align-top font-medium text-foreground">
                    {label}
                  </th>
                  <td className="py-2 text-right align-top tabular-nums text-muted-foreground">{value}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}

function InfoField({
  label,
  value,
  className,
  truncate,
}: {
  label: string
  value: string
  className?: string
  truncate?: boolean
}) {
  return (
    <div className={cn("min-w-0 space-y-1.5", className)}>
      <dt className="text-sm font-medium text-foreground">{label}</dt>
      <dd
        className={cn("text-sm leading-5 text-muted-foreground", truncate && "truncate")}
        title={truncate ? value : undefined}
      >
        {value}
      </dd>
    </div>
  )
}

export function SecretInfoLoadError({
  retryPending,
  onRetry,
}: {
  retryPending: boolean
  onRetry: () => void
}) {
  const { t } = useTranslation()
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-4 sm:px-6">
      <p role="alert" className="text-sm text-destructive">{t("secrets.detailsLoadError")}</p>
      <Button type="button" variant="outline" size="sm" disabled={retryPending} onClick={onRetry}>
        {retryPending ? t("common.loading") : t("secrets.retry")}
      </Button>
    </div>
  )
}
