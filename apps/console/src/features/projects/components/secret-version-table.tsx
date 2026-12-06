import { useCallback, useEffect, useRef, useState } from "react"
import { Copy, Eye, EyeOff, X } from "lucide-react"
import { useTranslation } from "react-i18next"
import { Badge, Button, CardTitle, FloatingHint, ScrollArea, ScrollBar, cn } from "@sb0rka/ui"
import { useConfirmDialog } from "@/components/confirm-dialog-provider"
import { useToast } from "@sb0rka/ui"
import { formatDateTime } from "@/lib/format-date"
import { useDisableSecret, useRevealSecretVersionValue } from "../hooks"
import type { SecretVersionResponse } from "../api"
import { getErrorMessage, useCopyHint } from "./secret-detail-helpers"
import styles from "./secret-version-table.module.css"

export const VERSION_TABLE_COLUMNS =
  "md:grid-cols-[minmax(5.5rem,9%)_minmax(0,1fr)_minmax(7rem,16%)_minmax(11rem,18%)]"

type SecretVersionLayout = "compact" | "generic"

export function SecretVersionRow({
  projectId,
  secretId,
  secretName,
  version,
  isLastRow,
  layout = "compact",
  showDisableAction = true,
}: {
  projectId: string
  secretId: string
  secretName: string
  version: SecretVersionResponse
  isLastRow: boolean
  layout?: SecretVersionLayout
  showDisableAction?: boolean
}) {
  const { t } = useTranslation()
  const confirm = useConfirmDialog()

  const disableSecret = useDisableSecret(projectId, secretId)
  const { showSuccess, showError } = useToast()
  const { message: copyMessage, copy: copyText, clear: clearCopyHint } = useCopyHint()

  const [visible, setVisible] = useState(false)
  const revealSecretVersionValue = useRevealSecretVersionValue(
    projectId,
    secretId,
    version.version_no,
  )
  const resetRevealedVersion = revealSecretVersionValue.reset

  const clearRevealedVersion = useCallback(() => {
    setVisible(false)
    resetRevealedVersion()
    clearCopyHint()
  }, [clearCopyHint, resetRevealedVersion])

  useEffect(() => {
    clearRevealedVersion()
  }, [version.version_no, clearRevealedVersion])

  async function handleDisableSecret(versionNo: number) {
    if (disableSecret.isPending) return

    const confirmed = await confirm({
      title: t("secrets.disableVersionTitle", { version: version.version_no }),
      description: t("secrets.disableVersionDescription"),
    })
    if (!confirmed) return

    try {
      await disableSecret.mutateAsync(versionNo)
      clearRevealedVersion()
      showSuccess(t("secrets.disabled", { name: secretName, version: versionNo }))
    } catch (error) {
      showError(getErrorMessage(error, t("secrets.disableError")))
    }
  }

  const maskedValue = "•••••••••••••••••••••••"
  const plaintext = revealSecretVersionValue.data?.value
  const displayedValue = visible && plaintext ? plaintext : maskedValue
  const isActive = version.state === "active"
  const canReveal = isActive || version.state === "disabled"
  const isGeneric = layout === "generic"
  const visibilityLabel = isGeneric
    ? t(visible ? "secrets.hideValue" : "secrets.revealValue")
    : t(visible ? "common.actions.hide" : "common.actions.show")
  const showEyeOff = isGeneric ? visible : !visible
  const disableLabel = isGeneric
    ? t("secrets.disableVersionTitle", { version: version.version_no })
    : t("secrets.disableVersion")
  const mobileGridAreas = canReveal
    ? "[grid-template-areas:'num_date'_'value_value']"
    : "[grid-template-areas:'num_date']"

  async function handleToggleSecretValue() {
    if (visible) {
      clearRevealedVersion()
      return
    }

    try {
      const revealed = await revealSecretVersionValue.mutateAsync()
      if (!revealed.value) {
        resetRevealedVersion()
        return
      }
      setVisible(true)
    } catch {
      showError(getErrorMessage(revealSecretVersionValue.error, t("secrets.revealError")))
    }
  }

  async function handleCopySecretValue() {
    if (revealSecretVersionValue.isPending) return

    try {
      if (visible) {
        await copyText(revealSecretVersionValue.data?.value)
        return
      }

      const revealed = await revealSecretVersionValue.mutateAsync()
      await copyText(revealed.value)
      resetRevealedVersion()
    } catch {
      showError(getErrorMessage(revealSecretVersionValue.error, t("secrets.revealError")))
    }
  }

  const statusLabel = isActive ? t("secrets.active") : t("secrets.inactive")
  const activeStatusVariant = isGeneric ? "active-solid" : "active"
  const statusVariant = isActive ? activeStatusVariant : "inactive"

  return (
    <div
      className={cn(
        "grid grid-cols-[minmax(0,1fr)_minmax(0,auto)] items-center gap-x-3 gap-y-2 overflow-hidden py-3",
        mobileGridAreas,
        isGeneric
          ? styles.row
          : cn(VERSION_TABLE_COLUMNS, "md:items-stretch md:gap-0 md:py-0 md:[grid-template-areas:'num_value_status_date']"),
        !isLastRow && "border-b border-border",
      )}
    >
      <div className={cn(
        "flex min-w-0 items-center gap-3 [grid-area:num]",
        isGeneric ? cn(styles.number, "flex-wrap gap-y-1") : "md:min-h-14 md:justify-center md:px-4 md:py-4",
      )}>
        <p className="text-sm font-medium tabular-nums text-foreground">
          {isGeneric ? `v${version.version_no}` : version.version_no}
        </p>
        <Badge className={cn("w-fit shrink-0", isGeneric ? styles.inlineStatus : "md:hidden")} variant={statusVariant}>
          {statusLabel}
        </Badge>
      </div>
      <div className={cn(
        "hidden min-h-14 min-w-0 items-center justify-center px-4 py-4 [grid-area:status]",
        isGeneric ? styles.status : "md:flex",
      )}>
        <Badge className="w-fit shrink-0" variant={statusVariant}>
          {statusLabel}
        </Badge>
      </div>
      <div
        className={cn(
          "relative min-w-0 flex-wrap items-center gap-2 [grid-area:value]",
          canReveal ? "flex" : "hidden",
          isGeneric ? styles.value : "md:flex md:min-h-14 md:flex-nowrap md:px-4 md:py-4",
        )}
      >
        {canReveal ? (
          <>
            <input
              type="text"
              readOnly
              value={displayedValue}
              aria-label={t("secrets.valueLabel")}
              autoComplete="off"
              spellCheck={false}
              className={cn(
                "h-9 min-w-0 flex-1 basis-0 cursor-text rounded-md border-0 bg-secondary px-2.5 font-mono text-xs font-semibold text-muted-foreground outline-none focus-visible:ring-1 focus-visible:ring-ring",
                isGeneric && styles.input,
              )}
            />
            <div className={isGeneric ? "relative ml-auto flex shrink-0 items-center gap-2" : "contents"}>
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="shrink-0"
                onClick={() => void handleCopySecretValue()}
                disabled={revealSecretVersionValue.isPending}
                title={t("secrets.copySecret")}
                aria-label={t("secrets.copySecret")}
              >
                <Copy className="h-4 w-4" />
              </Button>
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="shrink-0"
                onClick={() => void handleToggleSecretValue()}
                disabled={revealSecretVersionValue.isPending}
                title={isGeneric ? visibilityLabel : undefined}
                aria-label={visibilityLabel}
              >
                {showEyeOff ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </Button>
              {showDisableAction && (isActive ? (
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className={cn("shrink-0", isGeneric && styles.inlineDisable)}
                  onClick={() => void handleDisableSecret(version.version_no)}
                  disabled={disableSecret.isPending}
                  title={disableLabel}
                  aria-label={disableLabel}
                >
                  <X aria-hidden="true" className="h-4 w-4" />
                </Button>
              ) : (
                <span className={cn("h-9 w-9 shrink-0", isGeneric && styles.inlineDisable)} aria-hidden="true" />
              ))}
              <FloatingHint message={copyMessage} placement="bottom" align="end" />
            </div>
          </>
        ) : null}
      </div>
      <p className={cn(
        "min-w-0 max-w-full justify-self-end text-xs text-foreground [grid-area:date] sm:text-sm",
        isGeneric
          ? cn(styles.date, "text-right")
          : "truncate md:flex md:min-h-14 md:items-center md:justify-center md:justify-self-stretch md:px-4 md:py-4 md:text-center md:text-sm",
      )}>
        {formatDateTime(version.created_at)}
      </p>
      {isGeneric && showDisableAction && isActive && (
        <div className={cn("hidden items-center justify-end [grid-area:action]", styles.action)}>
          <Button
            type="button"
            variant="outline"
            onClick={() => void handleDisableSecret(version.version_no)}
            disabled={disableSecret.isPending}
            aria-label={disableLabel}
          >
            {t("secrets.disableVersion")}
          </Button>
        </div>
      )}
    </div>
  )
}

export function SecretVersionTable({
  projectId,
  secretId,
  secretName,
  versions,
  layout = "compact",
  showDisableAction = true,
}: {
  projectId: string
  secretId: string
  secretName: string
  versions: SecretVersionResponse[]
  layout?: SecretVersionLayout
  showDisableAction?: boolean
}) {
  const { t } = useTranslation()
  const isGeneric = layout === "generic"
  const headerRef = useRef<HTMLDivElement>(null)
  const viewportRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (isGeneric) return
    const viewport = viewportRef.current
    const header = headerRef.current
    if (!viewport || !header) return
    const sync = () => {
      header.style.transform = `translateX(-${viewport.scrollLeft}px)`
    }
    sync()
    viewport.addEventListener("scroll", sync, { passive: true })
    return () => viewport.removeEventListener("scroll", sync)
  }, [isGeneric, versions.length])

  return (
    <div className={cn(
      "flex min-w-0 flex-col",
      isGeneric && styles.container,
      isGeneric && !showDisableAction && styles.withoutDisableAction,
    )}>
      <div className={cn("hidden shrink-0 overflow-hidden", isGeneric ? styles.header : "md:block")}>
        <div
          ref={headerRef}
          className={cn(
            "grid w-full border-b border-border pr-3",
            isGeneric ? styles.headerGrid : cn(VERSION_TABLE_COLUMNS, "min-w-[860px]"),
          )}
        >
          <div className="flex h-12 min-w-0 items-center justify-center px-4 text-sm font-medium text-muted-foreground">
            {t("secrets.version")}
          </div>
          <div className="flex h-12 min-w-0 items-center px-4 text-sm font-medium text-muted-foreground">
            {t("secrets.valueLabel")}
          </div>
          <div className="flex h-12 min-w-0 items-center justify-center px-4 text-sm font-medium text-muted-foreground">
            {t("common.labels.status")}
          </div>
          <div className="flex h-12 min-w-0 items-center justify-center px-4 text-sm font-medium text-muted-foreground">
            {t("common.labels.createdAt")}
          </div>
        </div>
      </div>
      <ScrollArea
        type="always"
        viewportRef={viewportRef}
        className={cn(
          "max-h-[360px] [&_[data-radix-scroll-area-viewport]]:max-h-[inherit]",
          isGeneric ? styles.scrollArea : "md:max-h-[calc(360px-3rem)]",
        )}
      >
        <div className={cn("w-full pr-3", !isGeneric && "md:min-w-[860px]")}>
          {versions.map((version, index) => (
            <SecretVersionRow
              key={version.version_no}
              projectId={projectId}
              secretId={secretId}
              secretName={secretName}
              version={version}
              isLastRow={index === versions.length - 1}
              layout={layout}
              showDisableAction={showDisableAction}
            />
          ))}
        </div>
        {!isGeneric && <ScrollBar orientation="horizontal" />}
      </ScrollArea>
    </div>
  )
}

export function listPreviousVersions(
  secret: { current_version_no?: number; versions?: SecretVersionResponse[] } | undefined,
): SecretVersionResponse[] {
  const current = secret?.current_version_no
  return [...(secret?.versions ?? [])]
    .filter((version) => version.version_no !== current)
    .sort((left, right) => right.version_no - left.version_no)
}

export function SecretVersions({
  projectId,
  secretId,
  secretName,
  versions,
  layout = "compact",
  showDisableAction = true,
}: {
  projectId: string
  secretId: string
  secretName: string
  versions: SecretVersionResponse[]
  layout?: SecretVersionLayout
  showDisableAction?: boolean
}) {
  const { t } = useTranslation()

  return (
    <div className={layout === "generic" ? "px-4 pb-2 pt-4 sm:px-6 sm:pt-6" : "px-6 pb-2 pt-6"}>
      {layout === "generic" && (
        <CardTitle className="mb-2 text-xl">{t("secrets.previousVersions")}</CardTitle>
      )}
      <SecretVersionTable
        projectId={projectId}
        secretId={secretId}
        secretName={secretName}
        versions={versions}
        layout={layout}
        showDisableAction={showDisableAction}
      />
    </div>
  )
}
