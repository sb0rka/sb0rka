import { useEffect, useMemo, useRef, useState } from "react"
import { Copy, Database } from "lucide-react"
import { useNavigate, useParams } from "react-router-dom"
import { useTranslation } from "react-i18next"
import { ApiError } from "@/lib/api-client"
import { copyPlainText, credentialCopyErrorKey, isAbortError } from "@/lib/clipboard"
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  FloatingHint,
  Input,
  Label,
} from "@sb0rka/ui"
import { formatDateOnly } from "@/lib/format-date"
import { useConfirmDialog } from "@/components/confirm-dialog-provider"
import { useToast } from "@sb0rka/ui"
import { AddTagDialog } from "./components/add-tag-dialog"
import {
  useDatabase,
  useDatabaseCredentials,
  useDeactivateResource,
  useResources,
  useResourceTags,
  useAttachResourceTag,
  useUpdateDatabase,
} from "./hooks"
import { formatDraftTagLabel } from "./parse-draft-tag"
import type { DatabaseResponse } from "./api"
import {
  databaseStatusKey,
  getDatabaseStatusLabel,
  isDatabaseCredentialsAvailable,
} from "./components/get-database-status-label"
import { PageStagger, SlideIn } from "@/components/motion/page-entrance"
import { maskPostgresUri } from "./use-database-credentials"

/** Same masking length as the secret value field on `SecretDetails`. */
const SENSITIVE_MASK = "•••••••••••••••••••••••"

function getErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiError) {
    return error.message || fallback
  }
  if (error instanceof Error) {
    return error.message || fallback
  }
  return fallback
}

function databaseDetailStatusBadgeVariant(
  db: Pick<DatabaseResponse, "desired_runtime_state" | "resource_state">,
): "active" | "inactive" | "destructive" {
  const status = databaseStatusKey(db)
  if (status === "online") return "active"
  if (status === "failed") return "destructive"
  return "inactive"
}

type CopyHintAnchor =
  | "hostname"
  | "port"
  | "connectionDb"
  | "user"
  | "password"
  | "uri"

type ConnectionCopyFieldProps = {
  label: string
  displayText: string
  copyText: string | undefined
  disabled?: boolean
  copyAriaLabel: string
  onCopy: () => void
  hintMessage: string | null
  hintAnchor: CopyHintAnchor
  activeHintAnchor: CopyHintAnchor | null
}

function ConnectionCopyField({
  label,
  displayText,
  copyText,
  disabled,
  copyAriaLabel,
  onCopy,
  hintMessage,
  hintAnchor,
  activeHintAnchor,
}: ConnectionCopyFieldProps) {
  const canCopy = Boolean(copyText && !disabled)

  return (
    <div className="flex min-w-0 flex-1 flex-col gap-1.5">
      <Label className="text-sm font-medium text-foreground">{label}</Label>
      <div className="relative">
        <div className="flex flex-wrap items-center gap-3">
          <div className="min-w-0 flex-1 rounded-md bg-muted px-3 py-2">
            <p className="truncate font-mono text-base text-muted-foreground">{displayText}</p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="icon"
              disabled={!canCopy}
              title={copyAriaLabel}
              aria-label={copyAriaLabel}
              onClick={onCopy}
            >
              <Copy className="h-4 w-4" />
            </Button>
          </div>
        </div>
        <FloatingHint
          message={activeHintAnchor === hintAnchor ? hintMessage : null}
          placement="bottom"
          align="end"
        />
      </div>
    </div>
  )
}

type SensitiveConnectionFieldProps = {
  label: string
  displayedValue: string
  isVisible: boolean
  onToggle: () => void
  onCopy: () => void
  copyDisabled: boolean
  toggleDisabled: boolean
  copyAriaLabel: string
  toggleLabelShow: string
  toggleLabelHide: string
  hintMessage: string | null
  hintAnchor: CopyHintAnchor
  activeHintAnchor: CopyHintAnchor | null
}

function SensitiveConnectionField({
  label,
  displayedValue,
  isVisible,
  onToggle,
  onCopy,
  copyDisabled,
  toggleDisabled,
  copyAriaLabel,
  toggleLabelShow,
  toggleLabelHide,
  hintMessage,
  hintAnchor,
  activeHintAnchor,
}: SensitiveConnectionFieldProps) {
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-1.5">
      <Label className="text-sm font-medium text-foreground">{label}</Label>
      <div className="relative">
        <div className="flex flex-wrap items-center gap-3">
          <div className="min-w-0 flex-1 rounded-md bg-secondary px-3.5 py-2.5">
            <p className="select-text truncate font-mono text-xs font-semibold text-muted-foreground">
              {displayedValue}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="icon"
              onClick={onCopy}
              disabled={copyDisabled}
              title={copyAriaLabel}
              aria-label={copyAriaLabel}
            >
              <Copy className="h-4 w-4" />
            </Button>
            <Button
              type="button"
              variant="outline"
              className="min-w-[70.25px]"
              onClick={onToggle}
              disabled={toggleDisabled}
            >
              {isVisible ? toggleLabelHide : toggleLabelShow}
            </Button>
          </div>
        </div>
        <FloatingHint
          message={activeHintAnchor === hintAnchor ? hintMessage : null}
          placement="bottom"
          align="end"
        />
      </div>
    </div>
  )
}

export function DatabaseDetailPage() {
  const { t } = useTranslation()
  const confirm = useConfirmDialog()
  const { showSuccess, showError } = useToast()
  const { id = "", resourceId = "" } = useParams<{
    id: string
    resourceId: string
  }>()
  const navigate = useNavigate()
  const normalizedResourceId = resourceId.trim()
  const isValidResourceId = normalizedResourceId.length > 0

  const databaseQuery = useDatabase(id, isValidResourceId ? normalizedResourceId : undefined)
  const credentialsEnabled = Boolean(
    !databaseQuery.isError && databaseQuery.data && isDatabaseCredentialsAvailable(databaseQuery.data),
  )

  const resourcesQuery = useResources(id)
  const tagsQuery = useResourceTags(id, isValidResourceId ? normalizedResourceId : undefined)
  const updateDatabase = useUpdateDatabase(
    id,
    isValidResourceId ? normalizedResourceId : undefined,
  )
  const attachResourceTag = useAttachResourceTag(id)
  const deactivateResource = useDeactivateResource(
    id,
    isValidResourceId ? normalizedResourceId : undefined,
  )

  const credentials = useDatabaseCredentials(
    id,
    isValidResourceId ? normalizedResourceId : undefined,
    isValidResourceId && credentialsEnabled,
  )

  const resourceTimestamps = useMemo(() => {
    const row = resourcesQuery.data?.resources.find((r) => r.public_id === normalizedResourceId)
    return row ? { createdAt: row.created_at, updatedAt: row.updated_at } : null
  }, [resourcesQuery.data?.resources, normalizedResourceId])

  const parsedUri = credentials.fields
  const uriSource = credentials.uri
  const passwordValue = credentials.password

  const maskedUriDisplay = useMemo(() => {
    if (parsedUri) return maskPostgresUri(parsedUri)
    return "—"
  }, [parsedUri])

  const [description, setDescription] = useState("")
  const [isTagModalOpen, setIsTagModalOpen] = useState(false)
  const [copyHint, setCopyHint] = useState<string | null>(null)
  const [copyHintAnchor, setCopyHintAnchor] = useState<CopyHintAnchor | null>(null)
  const [isUserVisible, setIsUserVisible] = useState(false)
  const isPasswordVisible = passwordValue !== undefined
  const isUriVisible = uriSource !== undefined
  const copyTimeout = useRef<number | undefined>(undefined)

  useEffect(() => {
    setDescription(databaseQuery.data?.description ?? "")
  }, [databaseQuery.data?.description])

  useEffect(() => {
    setIsUserVisible(false)
    setCopyHint(null)
    setCopyHintAnchor(null)
    setIsTagModalOpen(false)
    return () => window.clearTimeout(copyTimeout.current)
  }, [id, normalizedResourceId, credentialsEnabled])

  const hasDescriptionChange =
    description.trim() !== (databaseQuery.data?.description ?? "").trim()

  function showCopyHint(message: string, anchor: CopyHintAnchor, durationMs: number) {
    setCopyHint(message)
    setCopyHintAnchor(anchor)
    window.clearTimeout(copyTimeout.current)
    copyTimeout.current = window.setTimeout(() => {
      setCopyHint(null)
      setCopyHintAnchor(null)
    }, durationMs)
  }

  async function copyWithHint(text: string, anchor: CopyHintAnchor) {
    if (!text) return
    try {
      await copyPlainText(text)
      showCopyHint(t("common.messages.copied"), anchor, 2000)
    } catch {
      showCopyHint(t("common.messages.copyFailed"), anchor, 3000)
    }
  }

  async function copySecretWithHint(field: "password" | "uri") {
    try {
      await credentials.copy(field)
      showCopyHint(t("common.messages.copied"), field, 2000)
    } catch (error) {
      if (!isAbortError(error)) showCopyHint(t(credentialCopyErrorKey(error, "databases.uriError")), field, 3000)
    }
  }

  function handleToggleUserVisible() {
    if (isUserVisible) {
      setIsUserVisible(false)
      setCopyHint(null)
      setCopyHintAnchor(null)
      return
    }
    setIsUserVisible(true)
  }

  async function toggleCredential(field: "password" | "uri", isVisible: boolean) {
    if (isVisible) {
      credentials.hide(field)
      setCopyHint(null)
      setCopyHintAnchor(null)
      return
    }
    try {
      await credentials.show(field)
    } catch (error) {
      if (!isAbortError(error)) showError(t("databases.uriError"))
    }
  }

  async function handleSave() {
    if (!hasDescriptionChange || updateDatabase.isPending) return

    try {
      await updateDatabase.mutateAsync({
        description,
      })
      showSuccess(t("common.messages.changesSaved"))
    } catch (error) {
      showError(getErrorMessage(error, t("profile.emailSaveError")))
    }
  }

  async function handleDeactivate() {
    if (deactivateResource.isPending) return

    const firstConfirmed = await confirm({
      title: t("databases.deleteTitle"),
      description: t("databases.deleteDescription"),
      confirmText: t("common.actions.delete"),
      cancelText: t("common.actions.cancel"),
      confirmVariant: "destructive",
    })

    if (!firstConfirmed) return

    const infoNode = (
      <div className="flex flex-col items-center gap-3 px-6">
        <Database className="h-8 w-8 shrink-0" id="icon" />
        <Label htmlFor="icon" className="text-xl">{databaseQuery.data?.name}</Label>
        <p>{t("databases.typeNameToConfirm")}</p>
      </div>
    )

    const strongConfirmed = await confirm({
      title: t("databases.deleteTitle"),
      infoNode,
      strongConfirmValue: databaseQuery.data?.name,
      confirmText: t("common.actions.delete"),
      cancelText: t("common.actions.cancel"),
      confirmVariant: "destructive",
    })

    if (!strongConfirmed) return

    try {
      await deactivateResource.mutateAsync()
      showSuccess(t("databases.deleted"))
      navigate(`/projects/${id}?tab=databases`)
    } catch (error) {
      showError(getErrorMessage(error, t("databases.deleteError")))
    }
  }

  const uriBusy = credentialsEnabled && credentials.isPending
  const parsedUriReady = Boolean(parsedUri)
  const parsedFieldsBusy = uriBusy && !parsedUriReady

  const displayedUsername = !parsedUriReady
    ? parsedFieldsBusy
      ? "…"
      : "—"
    : isUserVisible
      ? parsedUri!.username || "—"
      : SENSITIVE_MASK

  const displayedPassword = !parsedUriReady
    ? parsedFieldsBusy
      ? "…"
      : "—"
    : isPasswordVisible
      ? passwordValue || "—"
      : SENSITIVE_MASK

  const displayedFullUri =
    !parsedUriReady ? (uriBusy ? "…" : "—") : isUriVisible && uriSource
      ? uriSource
      : maskedUriDisplay

  const toggleFieldsDisabled =
    !credentialsEnabled || parsedFieldsBusy
  const uriCopyDisabled = !credentialsEnabled || !parsedUriReady || uriBusy

  if (!isValidResourceId) {
    return (
      <PageStagger className="flex flex-col gap-4">
        <SlideIn>
          <p className="text-sm text-destructive">{t("databases.invalidId")}</p>
        </SlideIn>
        <SlideIn>
          <Button variant="outline" onClick={() => navigate(`/projects/${id}?tab=databases`)}>
            {t("databases.backToList")}
          </Button>
        </SlideIn>
      </PageStagger>
    )
  }

  if (databaseQuery.isLoading) {
    return <p className="text-sm text-muted-foreground">{t("databases.loading")}</p>
  }

  if (databaseQuery.isError || !databaseQuery.data) {
    return (
      <PageStagger className="flex flex-col gap-4">
        <SlideIn>
          <p className="text-sm text-destructive">
            {getErrorMessage(databaseQuery.error, t("databases.loadError"))}
          </p>
        </SlideIn>
        <SlideIn>
          <Button variant="outline" onClick={() => navigate(`/projects/${id}?tab=databases`)}>
            {t("databases.backToList")}
          </Button>
        </SlideIn>
      </PageStagger>
    )
  }

  return (
    <PageStagger className="flex flex-col gap-6">
      <SlideIn className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            {databaseQuery.data.name}
          </h1>
          <Badge variant={databaseDetailStatusBadgeVariant(databaseQuery.data)}>
            {getDatabaseStatusLabel(t, databaseQuery.data)}
          </Badge>
        </div>
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-2">
            {tagsQuery.data?.tags.map((tag) => (
              <Badge key={tag.id}>{formatDraftTagLabel(tag)}</Badge>
            ))}
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 rounded-full px-2.5 text-xs font-semibold"
              onClick={() => {
                setIsTagModalOpen(true)
              }}
            >
              {t("databases.addTag")}
            </Button>
          </div>
        </div>
      </SlideIn>

      <div className="flex flex-col gap-6">
        <SlideIn>
        <Card className="overflow-hidden shadow-sm">
          <CardContent className="grid gap-6 px-6 py-6 md:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <p className="text-sm font-medium text-foreground">{t("common.labels.createdAt")}</p>
              <p className="text-base text-muted-foreground">
                {formatDateOnly(resourceTimestamps?.createdAt)}
              </p>
            </div>
            <div className="flex flex-col gap-1.5">
              <p className="text-sm font-medium text-foreground">{t("common.labels.updatedAt")}</p>
              <p className="text-base text-muted-foreground">
                {formatDateOnly(resourceTimestamps?.updatedAt)}
              </p>
            </div>
          </CardContent>
          <div className="border-t border-border px-6 pb-6">
            <div className="flex flex-col gap-1.5 pt-6">
              <Label htmlFor="database-description">{t("common.labels.description")}</Label>
              <Input
                id="database-description"
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                placeholder={t("databases.descriptionPlaceholder")}
              />
            </div>
          </div>
          <CardFooter className="border-t border-border px-6 py-6">
            <div className="flex flex-col gap-2">
              <Button
                className="self-start"
                onClick={handleSave}
                disabled={!hasDescriptionChange || updateDatabase.isPending}
              >
                {updateDatabase.isPending ? t("common.saving") : t("common.actions.saveChanges")}
              </Button>
            </div>
          </CardFooter>
        </Card>
        </SlideIn>

        <SlideIn>
        <Card className="shadow-sm">
          <CardHeader className="gap-1.5 border-b border-border pb-6">
            <CardTitle className="text-xl font-semibold tracking-tight text-card-foreground">
              {t("databases.accessTitle")}
            </CardTitle>
            <CardDescription>{t("databases.accessDescription")}</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4 border-b border-border px-6 py-6">
            {!credentialsEnabled ? (
              <p className="text-sm text-muted-foreground">
                {t("databases.credentialsUnavailableNotice", {
                  status: getDatabaseStatusLabel(t, databaseQuery.data),
                })}
              </p>
            ) : null}
            <div className="flex flex-col gap-4 md:flex-row">
              <ConnectionCopyField
                label={t("databases.hostname")}
                displayText={
                  parsedUriReady ? parsedUri!.hostname : parsedFieldsBusy ? "…" : "—"
                }
                copyText={parsedUri?.hostname}
                disabled={toggleFieldsDisabled || !parsedUriReady}
                copyAriaLabel={`${t("databases.copyField")}: ${t("databases.hostname")}`}
                onCopy={() =>
                  parsedUri && void copyWithHint(parsedUri.hostname, "hostname")
                }
                hintMessage={copyHint}
                hintAnchor="hostname"
                activeHintAnchor={copyHintAnchor}
              />
              <ConnectionCopyField
                label={t("databases.port")}
                displayText={
                  parsedUriReady ? parsedUri!.port : parsedFieldsBusy ? "…" : "—"
                }
                copyText={parsedUri?.port}
                disabled={toggleFieldsDisabled || !parsedUriReady}
                copyAriaLabel={`${t("databases.copyField")}: ${t("databases.port")}`}
                onCopy={() =>
                  parsedUri && void copyWithHint(parsedUri.port, "port")
                }
                hintMessage={copyHint}
                hintAnchor="port"
                activeHintAnchor={copyHintAnchor}
              />
            </div>
            <div className="flex flex-col gap-4 md:flex-row">
              <SensitiveConnectionField
                label={t("databases.username")}
                displayedValue={displayedUsername}
                isVisible={isUserVisible}
                onToggle={handleToggleUserVisible}
                onCopy={() =>
                  parsedUri && void copyWithHint(parsedUri.username, "user")
                }
                copyDisabled={toggleFieldsDisabled || !parsedUriReady}
                toggleDisabled={toggleFieldsDisabled || !parsedUriReady}
                copyAriaLabel={`${t("databases.copyField")}: ${t("databases.username")}`}
                toggleLabelShow={t("common.actions.show")}
                toggleLabelHide={t("common.actions.hide")}
                hintMessage={copyHint}
                hintAnchor="user"
                activeHintAnchor={copyHintAnchor}
              />
              <SensitiveConnectionField
                label={t("databases.password")}
                displayedValue={displayedPassword}
                isVisible={isPasswordVisible}
                onToggle={() => void toggleCredential("password", isPasswordVisible)}
                onCopy={() => void copySecretWithHint("password")}
                copyDisabled={!isPasswordVisible && (toggleFieldsDisabled || !parsedUriReady)}
                toggleDisabled={!isPasswordVisible && (toggleFieldsDisabled || !parsedUriReady)}
                copyAriaLabel={`${t("databases.copyField")}: ${t("databases.password")}`}
                toggleLabelShow={t("common.actions.show")}
                toggleLabelHide={t("common.actions.hide")}
                hintMessage={copyHint}
                hintAnchor="password"
                activeHintAnchor={copyHintAnchor}
              />
            </div>
            <div className="flex flex-col gap-4 md:flex-row">
              <ConnectionCopyField
                label={t("databases.connectionDb")}
                displayText={
                  parsedUriReady ? parsedUri!.database : parsedFieldsBusy ? "…" : "—"
                }
                copyText={parsedUri?.database}
                disabled={toggleFieldsDisabled || !parsedUriReady}
                copyAriaLabel={`${t("databases.copyField")}: ${t("databases.connectionDb")}`}
                onCopy={() =>
                  parsedUri && void copyWithHint(parsedUri.database, "connectionDb")
                }
                hintMessage={copyHint}
                hintAnchor="connectionDb"
                activeHintAnchor={copyHintAnchor}
              />
              <div className="hidden min-w-0 flex-1 md:block" aria-hidden />
            </div>
            {credentialsEnabled && credentials.isError ? (
              <div className="flex flex-wrap items-center gap-2" role="alert">
                <p className="text-sm text-destructive">{t("databases.uriError")}</p>
                {!parsedUriReady && (
                  <Button type="button" variant="outline" size="sm" onClick={() => void credentials.retry()}>
                    {t("databases.retryCredentials")}
                  </Button>
                )}
              </div>
            ) : null}
          </CardContent>
          <CardContent className="px-6 py-6">
            <div className="flex flex-col gap-1.5">
              <Label>{t("databases.fullUri")}</Label>
              <div className="relative">
                <div className="flex flex-wrap items-center gap-3">
                  <div className="min-w-0 flex-1 rounded-md bg-secondary px-3.5 py-2.5">
                    <p className="select-text truncate font-mono text-xs font-semibold text-muted-foreground">
                      {displayedFullUri}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      disabled={!isUriVisible && uriCopyDisabled}
                      title={t("databases.copyUri")}
                      aria-label={t("databases.copyUri")}
                      onClick={() => void copySecretWithHint("uri")}
                    >
                      <Copy className="h-4 w-4" />
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      className="min-w-[70.25px]"
                      onClick={() => void toggleCredential("uri", isUriVisible)}
                      disabled={!isUriVisible && uriCopyDisabled}
                    >
                      {isUriVisible ? t("common.actions.hide") : t("common.actions.show")}
                    </Button>
                  </div>
                </div>
                <FloatingHint
                  message={copyHintAnchor === "uri" ? copyHint : null}
                  placement="bottom"
                  align="end"
                />
              </div>
            </div>
          </CardContent>
        </Card>
        </SlideIn>

        <SlideIn>
        <Card className="overflow-hidden shadow-sm">
          <CardHeader className="gap-1.5 border-b border-border pb-6">
            <CardTitle className="text-xl font-semibold tracking-tight text-card-foreground">
              {t("projects.settings.dangerTitle")}
            </CardTitle>
            <CardDescription>{t("databases.dangerDescription")}</CardDescription>
          </CardHeader>
          <CardFooter className="flex-col items-start gap-2 px-6 py-6">
            <Button
              variant="delete"
              className="h-auto w-[180px] justify-center px-4 py-2"
              onClick={handleDeactivate}
              disabled={deactivateResource.isPending}
            >
              {deactivateResource.isPending
                ? t("common.deleting")
                : t("databases.deleteButton")}
            </Button>
          </CardFooter>
        </Card>
        </SlideIn>
      </div>

      <AddTagDialog
        open={isTagModalOpen}
        onOpenChange={setIsTagModalOpen}
        inputId={`database-draft-tag-${normalizedResourceId}`}
        isSubmitting={attachResourceTag.isPending}
        checkDuplicate={(parsed) =>
          tagsQuery.data?.tags.some(
            (tag) => tag.tag_key === parsed.tag_key && tag.tag_value === parsed.tag_value,
          )
            ? t("common.messages.tagDuplicate")
            : null
        }
        mapSubmitError={(err) => getErrorMessage(err, t("common.messages.tagAddError"))}
        onSubmit={async (parsed) => {
          if (!isValidResourceId) return false
          await attachResourceTag.mutateAsync({
            resourceId: normalizedResourceId,
            data: parsed,
          })
          showSuccess(t("common.messages.tagAdded"))
        }}
      />
    </PageStagger>
  )
}
