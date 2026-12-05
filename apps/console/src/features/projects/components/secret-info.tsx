import { useId, useState } from "react"
import { useTranslation } from "react-i18next"
import { Button, Textarea, cn, useToast } from "@sb0rka/ui"
import { formatDateTime } from "@/lib/format-date"
import type { SecretResponse } from "../api"
import { useUpdateSecretMetadata } from "../hooks"
import { getErrorMessage, normalizeSecretDescription } from "./secret-detail-helpers"

export function SecretInfo({ projectId, secret }: { projectId: string; secret: SecretResponse }) {
  const { t } = useTranslation()
  const { showSuccess, showError } = useToast()
  const updateMetadata = useUpdateSecretMetadata(projectId, secret.public_id)
  const [descriptionDraft, setDescriptionDraft] = useState<string | null>(null)
  const descriptionLabelId = useId()
  const savedDescription = normalizeSecretDescription(secret.description)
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

  return (
    <div className="grid px-4 py-4 sm:p-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <div className="min-w-0 lg:pr-6">
        <label htmlFor={descriptionLabelId} className="block text-sm font-medium text-foreground">
          {t("secrets.secretDescription")}
        </label>
        <Textarea
          id={descriptionLabelId}
          rows={3}
          placeholder={t("secrets.addDescription")}
          value={descriptionDraft ?? savedDescription}
          readOnly={updateMetadata.isPending}
          aria-busy={updateMetadata.isPending}
          onChange={(event) => setDescriptionDraft(event.target.value)}
          onBlur={() => void saveDescription()}
          className="mt-2 resize-y"
        />
      </div>

      <dl className="mt-4 grid min-w-0 grid-cols-2 content-start gap-x-4 gap-y-4 border-t border-border pt-4 lg:mt-0 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0 xl:grid-cols-[minmax(0,0.8fr)_minmax(0,1fr)_minmax(0,1.2fr)]">
        <InfoField label={t("secrets.payloadKind")} value={secret.payload_kind || "—"} />
        <InfoField label={t("secrets.createdBy")} value={creator || "—"} truncate />
        <InfoField label={t("common.labels.createdAt")} value={formatDateTime(secret.created_at)} />
        <InfoField
          label={t("common.labels.updatedAt")}
          value={formatDateTime(secret.updated_at)}
          className="xl:col-start-3 xl:row-start-2"
        />
        <InfoField
          label={t("secrets.scheduledDestroyAt")}
          value={
            secret.scheduled_destroy_at
              ? formatDateTime(secret.scheduled_destroy_at)
              : t("secrets.destroyNotScheduled")
          }
          className="xl:col-start-2 xl:row-start-2"
        />
      </dl>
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
