import { useId, useLayoutEffect, useRef, useState, type FormEvent } from "react"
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
  const editButton = useRef<HTMLButtonElement>(null)
  const restoreEditFocus = useRef(false)
  const isEditing = descriptionDraft !== null
  const savedDescription = normalizeSecretDescription(secret.description)
  const creator = [secret.created_by_subject_kind, secret.created_by_subject_id]
    .filter(Boolean)
    .join(" ")

  useLayoutEffect(() => {
    if (!isEditing && restoreEditFocus.current) {
      restoreEditFocus.current = false
      editButton.current?.focus()
    }
  }, [isEditing])

  async function saveDescription(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (descriptionDraft === null || descriptionDraft === savedDescription || updateMetadata.isPending) {
      return
    }

    const form = event.currentTarget
    try {
      await updateMetadata.mutateAsync({ description: descriptionDraft })
      restoreEditFocus.current = form.contains(document.activeElement) || document.activeElement === document.body
      setDescriptionDraft(null)
      showSuccess(t("secrets.updateDescriptionSuccess"))
    } catch (error) {
      showError(getErrorMessage(error, t("secrets.updateDescriptionError")))
    }
  }

  return (
    <div className="grid px-4 py-4 sm:p-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <div className="min-w-0 lg:pr-6">
        <h3 id={descriptionLabelId} className="text-sm font-medium text-foreground">
          {t("secrets.secretDescription")}
        </h3>
        {descriptionDraft !== null ? (
          <form className="mt-2 space-y-3" onSubmit={saveDescription}>
            <Textarea
              autoFocus
              rows={3}
              value={descriptionDraft}
              readOnly={updateMetadata.isPending}
              onChange={(event) => setDescriptionDraft(event.target.value)}
              aria-labelledby={descriptionLabelId}
              className="resize-y"
            />
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="submit"
                size="sm"
                disabled={descriptionDraft === savedDescription || updateMetadata.isPending}
              >
                {updateMetadata.isPending ? t("common.saving") : t("common.actions.saveChanges")}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={updateMetadata.isPending}
                onClick={() => {
                  restoreEditFocus.current = true
                  setDescriptionDraft(null)
                }}
              >
                {t("common.actions.cancel")}
              </Button>
            </div>
          </form>
        ) : (
          <>
            {savedDescription && (
              <p className="mt-1.5 whitespace-pre-wrap break-words text-sm leading-5 text-muted-foreground">
                {savedDescription}
              </p>
            )}
            <Button
              ref={editButton}
              type="button"
              variant="outline"
              size="sm"
              className="mt-2"
              onClick={() => setDescriptionDraft(savedDescription)}
            >
              {t(savedDescription ? "secrets.editDescription" : "secrets.addDescription")}
            </Button>
          </>
        )}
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
