import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react"
import { Copy, Eye, EyeOff, KeyRound, Pencil, Share, X } from "lucide-react"
import { useTranslation } from "react-i18next"
import {
  Badge,
  Button,
  buttonPressClass,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  FloatingHint,
  Input,
  Label,
  cn,
} from "@sb0rka/ui"
import { useConfirmDialog } from "@/components/confirm-dialog-provider"
import { useToast } from "@sb0rka/ui"
import {
  useAttachResourceTag,
  useDetachResourceTag,
  useDeleteSecret,
  useResourceTags,
  useRevealSecretValue,
  useUpdateSecretValue,
  useSecret,
} from "../hooks"
import { isLlmKeySecret } from "../llm-keys-utils"
import { formatDraftTagLabel } from "../parse-draft-tag"
import { AddTagDialog } from "./add-tag-dialog"
import type { SecretRow } from "./project-detail-tab-types"
import { PageStagger, SlideIn } from "@/components/motion/page-entrance"
import type { TagResponse } from "../api"
import {
  getErrorMessage,
  useCopyHint,
} from "./secret-detail-helpers"
import { SecretVersions, listPreviousVersions } from "./secret-version-table"
import { SecretInfo, SecretInfoLoadError } from "./secret-info"
import { LlmSecretDetails } from "./llm-secret-details"

interface SecretDetailsProps {
  projectId: string
  secret: SecretRow
  onClose: () => void
}

function SecretTitleRow({ secret }: { secret: SecretRow }) {
  return (
    <div className="flex min-w-0 items-center justify-between gap-6">
      <h3
        className="min-w-0 flex-1 truncate text-base font-semibold tracking-tight md:text-2xl"
        title={secret.name}
      >
        {secret.name}
      </h3>
      <div className="flex min-w-0 shrink-0 items-center gap-3">
        <SecretPublicId publicId={secret.id} />
        <SecretShareButton />
      </div>
    </div>
  )
}

function SecretPublicId({ publicId }: { publicId: string }) {
  const { t } = useTranslation()
  const { message, copy } = useCopyHint()
  const copyIdLabel = t("secrets.copyPublicId")

  return (
    <div className="relative flex min-w-0 shrink-0 items-center gap-2">
      <button
        type="button"
        onClick={() => void copy(publicId)}
        className={cn(
          "inline-flex shrink-0 items-center justify-center text-muted-foreground",
          buttonPressClass,
        )}
        aria-label={copyIdLabel}
        title={copyIdLabel}
      >
        <Copy className="size-4 shrink-0" aria-hidden="true" />
      </button>
      <span
        className="max-w-[14rem] truncate text-left text-sm leading-5 text-muted-foreground sm:max-w-[22rem]"
        title={publicId}
      >
        {publicId}
      </span>
      <FloatingHint message={message} placement="bottom" align="end" />
    </div>
  )
}

function SecretShareButton() {
  const { t } = useTranslation()
  const { message, copy } = useCopyHint()
  const copyLinkLabel = t("secrets.copyLink")

  return (
    <div className="relative mr-1 flex shrink-0 items-center">
      <button
        type="button"
        onClick={() => void copy(window.location.href, t("secrets.urlCopied"))}
        className={cn(
          "inline-flex shrink-0 items-center justify-center text-muted-foreground",
          buttonPressClass,
        )}
        aria-label={copyLinkLabel}
        title={copyLinkLabel}
      >
        <Share className="size-4 shrink-0" aria-hidden="true" />
      </button>
      <FloatingHint
        message={message}
        placement="bottom"
        align="end"
        className="w-max max-w-[calc(100vw-2rem)]"
      />
    </div>
  )
}

export function SecretDetails({ projectId, secret, onClose }: SecretDetailsProps) {
  const { t } = useTranslation()
  const confirm = useConfirmDialog()
  const { showSuccess, showError } = useToast()
  const tagsQuery = useResourceTags(projectId, secret.id)
  const attachResourceTag = useAttachResourceTag(projectId)
  const detachResourceTag = useDetachResourceTag(projectId)
  const secretQuery = useSecret(projectId, secret.id, {
    refetchOnWindowFocus: "always",
  })
  const revealSecretValue = useRevealSecretValue(projectId, secret.id)
  const resetRevealedSecret = revealSecretValue.reset
  const deleteSecret = useDeleteSecret(projectId, secret.id)
  const updateSecretValue = useUpdateSecretValue(projectId)

  const [isValueVisible, setIsValueVisible] = useState(false)
  const [isUpdateDialogOpen, setIsUpdateDialogOpen] = useState(false)
  const [updateValueDraft, setUpdateValueDraft] = useState("")
  const [isUpdateValueVisible, setIsUpdateValueVisible] = useState(false)
  const [isTagModalOpen, setIsTagModalOpen] = useState(false)
  const revealRequest = useRef(0)
  const { message: copySecretMessage, copy: copyText, clear: clearCopyHint } = useCopyHint()
  const currentVersion = secretQuery.data?.current_version_no
  const revealedSecret = revealSecretValue.data
  const visibleValue = isValueVisible && revealedSecret?.version_no === currentVersion
    ? revealedSecret?.value
    : undefined
  // An LLM key owns a generated value and a model allowlist, so the generic
  // value editor and version list would let users break the key by hand.
  const isLlmKey = secretQuery.data ? isLlmKeySecret(secretQuery.data) : false

  const clearRevealedSecret = useCallback(() => {
    revealRequest.current += 1
    setIsValueVisible(false)
    resetRevealedSecret()
    clearCopyHint()
  }, [clearCopyHint, resetRevealedSecret])

  useLayoutEffect(() => {
    clearRevealedSecret()
    return () => {
      // A response can arrive after the user has left this version.
      revealRequest.current += 1
    }
  }, [projectId, secret.id, currentVersion, clearRevealedSecret])

  useEffect(() => {
    setIsUpdateDialogOpen(false)
    setUpdateValueDraft("")
    setIsUpdateValueVisible(false)
    setIsTagModalOpen(false)
  }, [projectId, secret.id])

  async function handleSecretValue(action: "toggle" | "copy") {
    if (currentVersion === undefined || revealSecretValue.isPending) return

    if (visibleValue) {
      if (action === "copy") {
        await copyText(visibleValue)
      } else {
        clearRevealedSecret()
      }
      return
    }

    const request = ++revealRequest.current
    try {
      const revealed = await revealSecretValue.mutateAsync()
      if (request !== revealRequest.current) return

      if (revealed.version_no !== currentVersion || !revealed.value) {
        resetRevealedSecret()
        if (revealed.version_no > currentVersion) void secretQuery.refetch()
        return
      }

      if (action === "toggle") {
        setIsValueVisible(true)
      } else {
        resetRevealedSecret()
        await copyText(revealed.value)
      }
    } catch (error) {
      if (request === revealRequest.current) {
        showError(getErrorMessage(error, t("secrets.revealError")))
      }
    }
  }

  function handleUpdateDialogOpenChange(next: boolean) {
    if (!next) {
      setUpdateValueDraft("")
      setIsUpdateValueVisible(false)
    }
    setIsUpdateDialogOpen(next)
  }

  async function handleUpdateValueSubmit(event: FormEvent) {
    event.preventDefault()
    const trimmed = updateValueDraft.trim()
    if (!trimmed || updateSecretValue.isPending) {
      return
    }

    try {
      await updateSecretValue.mutateAsync({
        resourceId: secret.id,
        secret_value: updateValueDraft,
      })
      handleUpdateDialogOpenChange(false)
      clearRevealedSecret()
      showSuccess(t("secrets.updateValueSuccess"))
    } catch (error) {
      showError(getErrorMessage(error, t("secrets.updateValueError")))
    }
  }

  async function handleDeleteSecret() {
    if (deleteSecret.isPending) return

    const infoNode = (
      <div className="flex flex-col items-center gap-3 px-6">
        <KeyRound className="h-8 w-8 shrink-0" id="icon" />
        <Label htmlFor="icon" className="text-lg">{secret.name}</Label>
        <p>{t("secrets.typeNameToConfirm")}</p>
      </div>
    )

    const confirmed = await confirm({
      title: t("secrets.deleteTitle"),
      description: t("secrets.deleteDescription"),
      infoNode,
      strongConfirmValue: secret.name,
      confirmText: t("common.actions.delete"),
      cancelText: t("common.actions.cancel"),
      confirmVariant: "destructive",
    })
    if (!confirmed) return

    try {
      await deleteSecret.mutateAsync()
      showSuccess(t("secrets.deleted"))
      onClose()
    } catch (error) {
      showError(getErrorMessage(error, t("secrets.deleteError")))
    }
  }

  const maskedValue = "••••••••••"
  const displayedValue = visibleValue || maskedValue
  const valueVisibilityLabel = t(visibleValue ? "secrets.hideValue" : "secrets.revealValue")
  const updateValueLabel = t("secrets.updateValue")
  const updateValueVisibilityLabel = t(isUpdateValueVisible ? "secrets.hideValue" : "secrets.revealValue")

  const versions = listPreviousVersions(secretQuery.data)

  const retrySecretDetails = (
    <SecretInfoLoadError
      retryPending={secretQuery.isFetching}
      onRetry={() => void secretQuery.refetch()}
    />
  )

  return (
    <PageStagger className="flex flex-col gap-6">
      <SlideIn className="flex flex-col gap-2">
        <SecretTitleRow secret={secret} />
        <SecretTags
          tags={tagsQuery.data?.tags}
          isDetaching={detachResourceTag.isPending}
          detachingTagId={detachResourceTag.variables?.tagId}
          onOpenAddTag={() => setIsTagModalOpen(true)}
          onDetach={async (tagId) => {
            try {
              await detachResourceTag.mutateAsync({ resourceId: secret.id, tagId })
              showSuccess(t("common.messages.tagDetached"))
            } catch (err) {
              showError(getErrorMessage(err, t("common.messages.tagDetachError")))
            }
          }}
        />
      </SlideIn>

      {isLlmKey && secretQuery.data ? (
        <LlmSecretDetails
          key={secretQuery.data.public_id}
          projectId={projectId}
          secret={secretQuery.data}
          onDeleted={onClose}
        />
      ) : !secretQuery.data ? (
        <SlideIn>
          <Card>
            {secretQuery.isError ? retrySecretDetails : (
              <CardContent className="py-6">
                <p role="status" className="text-sm text-muted-foreground">{t("common.loading")}</p>
              </CardContent>
            )}
          </Card>
        </SlideIn>
      ) : (
        <>
          <SlideIn>
            <Card className="min-w-0">
              <CardHeader className="p-4 sm:px-6 sm:pt-6">
                <CardTitle className="text-xl tabular-nums">
                  {currentVersion
                    ? t("secrets.currentVersionHeading", { version: currentVersion })
                    : t("secrets.currentValue")}
                </CardTitle>
              </CardHeader>
              <CardContent className="flex items-center gap-2 px-4 pb-4 sm:flex-wrap sm:gap-3 sm:px-6 sm:pb-6">
                <div className="relative flex min-w-0 max-w-xl flex-1 items-center gap-2 sm:flex-[1_1_17rem]">
                  <input
                    type="text"
                    readOnly
                    value={displayedValue}
                    aria-label={t("secrets.currentValue")}
                    autoComplete="off"
                    spellCheck={false}
                    className="h-11 min-w-0 flex-1 cursor-text rounded-md border-0 bg-secondary px-2.5 font-mono text-xs font-semibold text-muted-foreground outline-none focus-visible:ring-1 focus-visible:ring-ring sm:h-9"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="h-11 w-11 shrink-0 sm:h-9 sm:w-9"
                    onClick={() => void handleSecretValue("copy")}
                    disabled={revealSecretValue.isPending}
                    title={t("secrets.copySecret")}
                    aria-label={t("secrets.copySecret")}
                  >
                    <Copy className="h-4 w-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="h-11 w-11 shrink-0 sm:h-9 sm:w-9"
                    onClick={() => void handleSecretValue("toggle")}
                    disabled={revealSecretValue.isPending}
                    title={valueVisibilityLabel}
                    aria-label={valueVisibilityLabel}
                  >
                    {visibleValue ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </Button>
                  <FloatingHint message={copySecretMessage} placement="bottom" align="end" />
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="h-11 w-11 shrink-0 sm:h-9 sm:w-auto sm:px-4"
                  onClick={() => handleUpdateDialogOpenChange(true)}
                  disabled={revealSecretValue.isPending || updateSecretValue.isPending}
                  title={updateValueLabel}
                  aria-label={updateValueLabel}
                >
                  <Pencil aria-hidden="true" className="h-4 w-4 sm:hidden" />
                  <span className="hidden sm:inline">{updateValueLabel}</span>
                </Button>
              </CardContent>
              <div className="border-t border-border">
                <SecretInfo
                  key={secretQuery.data.public_id}
                  projectId={projectId}
                  secret={secretQuery.data}
                  layout="generic"
                />
                {secretQuery.isError && <div className="border-t border-border">{retrySecretDetails}</div>}
              </div>
            </Card>
          </SlideIn>

          {versions.length > 0 && (
            <SlideIn>
              <Card className="min-w-0">
                <SecretVersions
                  projectId={projectId}
                  secretId={secret.id}
                  secretName={secret.name}
                  versions={versions}
                  layout="generic"
                />
              </Card>
            </SlideIn>
          )}

          <SlideIn>
            <Card>
              <CardHeader className="items-start p-4 sm:flex-row sm:items-center sm:justify-between sm:p-6">
                <div className="space-y-2">
                  <CardTitle className="text-xl">{t("projects.settings.dangerTitle")}</CardTitle>
                  <CardDescription>{t("secrets.dangerDescription")}</CardDescription>
                </div>
                <Button
                  type="button"
                  className="shrink-0 max-sm:w-full max-sm:min-h-11 max-sm:border-destructive"
                  variant="delete"
                  onClick={() => void handleDeleteSecret()}
                  disabled={deleteSecret.isPending}
                >
                  {deleteSecret.isPending ? t("common.deleting") : t("secrets.deleteButton")}
                </Button>
              </CardHeader>
            </Card>
          </SlideIn>
        </>
      )}

      <Dialog open={isUpdateDialogOpen} onOpenChange={handleUpdateDialogOpenChange}>
        <DialogContent>
          <form onSubmit={handleUpdateValueSubmit} autoComplete="off">
            <DialogHeader>
              <DialogTitle>{t("secrets.updateValueTitle")}</DialogTitle>
              <DialogDescription>{t("secrets.updateValueDescription")}</DialogDescription>
            </DialogHeader>

            <div className="flex flex-col gap-4 px-6 pb-6">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="update-secret-value">{t("secrets.valueLabel")}</Label>
                <div className="flex items-center gap-2">
                  {/* A native password field can trigger the browser's save-password prompt. */}
                  <Input
                    id="update-secret-value"
                    type="text"
                    autoComplete="off"
                    autoCorrect="off"
                    autoCapitalize="off"
                    spellCheck={false}
                    data-lpignore="true"
                    data-1p-ignore="true"
                    data-form-type="other"
                    placeholder={t("secrets.valuePlaceholder")}
                    value={updateValueDraft}
                    onChange={(e) => setUpdateValueDraft(e.target.value)}
                    className={cn(
                      "min-w-0",
                      !isUpdateValueVisible && updateValueDraft !== "" && "[-webkit-text-security:disc]",
                    )}
                    autoFocus
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="shrink-0"
                    onClick={() => setIsUpdateValueVisible((visible) => !visible)}
                    aria-controls="update-secret-value"
                    aria-label={updateValueVisibilityLabel}
                    title={updateValueVisibilityLabel}
                  >
                    {isUpdateValueVisible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </Button>
                </div>
              </div>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => handleUpdateDialogOpenChange(false)}
                disabled={updateSecretValue.isPending}
              >
                {t("common.actions.cancel")}
              </Button>
              <Button
                type="submit"
                disabled={
                  !updateValueDraft.trim() || updateSecretValue.isPending
                }
              >
                {updateSecretValue.isPending ? t("common.creating") : t("common.actions.saveChanges")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AddTagDialog
        open={isTagModalOpen}
        onOpenChange={setIsTagModalOpen}
        inputId={`secret-draft-tag-${secret.id}`}
        isSubmitting={attachResourceTag.isPending}
        checkDuplicate={(parsed) =>
          tagsQuery.data?.tags.some(
            (tag: TagResponse) => tag.tag_key === parsed.tag_key && tag.tag_value === parsed.tag_value,
          )
            ? t("common.messages.tagDuplicate")
            : null
        }
        mapSubmitError={(err) => getErrorMessage(err, t("common.messages.tagAddError"))}
        onSubmit={async (parsed) => {
          await attachResourceTag.mutateAsync({
            resourceId: secret.id,
            data: parsed,
          })
          showSuccess(t("common.messages.tagAdded"))
        }}
      />
    </PageStagger>
  )
}

function SecretTags({
  tags,
  isDetaching,
  detachingTagId,
  onOpenAddTag,
  onDetach,
}: {
  tags: TagResponse[] | undefined
  isDetaching: boolean
  detachingTagId: number | undefined
  onOpenAddTag: () => void
  onDetach: (tagId: number) => Promise<void>
}) {
  const { t } = useTranslation()

  return (
    <SlideIn className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-2">
        {tags?.map((tag) => {
          const canDetach = !tag.is_system && !tag.is_readonly
          const tagDetaching = isDetaching && detachingTagId === tag.id
          return (
            <Badge key={tag.id} className={cn("h-7", canDetach ? "gap-0.5 pr-1" : undefined)}>
              <span className="flex h-5 items-center leading-none [text-box:trim-both_ex_alphabetic]">
                {formatDraftTagLabel(tag)}
              </span>
              {canDetach ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-5 w-5 shrink-0 rounded-full p-0 leading-none"
                  disabled={tagDetaching}
                  aria-label={t("common.messages.tagDetach")}
                  onClick={() => void onDetach(tag.id)}
                >
                  <X className="h-4 w-4 text-muted-foreground hover:text-foreground" />
                </Button>
              ) : null}
            </Badge>
          )
        })}
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-7 rounded-full px-2.5 text-xs font-semibold leading-none [text-box:trim-both_ex_alphabetic]"
          onClick={onOpenAddTag}
        >
          {t("databases.addTag")}
        </Button>
      </div>
    </SlideIn>
  )
}
