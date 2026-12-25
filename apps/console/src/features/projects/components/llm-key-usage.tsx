import { useId } from "react"
import { useTranslation } from "react-i18next"
import { Copy } from "lucide-react"
import { Button, Label, useToast } from "@sb0rka/ui"
import { copyPlainText, credentialCopyErrorKey, isAbortError } from "@/lib/clipboard"
import { chatCompletionsCurl, shellQuote } from "../models-utils"

const llmKeyEnv = "SB0RKA_LLM_KEY"

export const maskedLlmKeyExport = `export ${llmKeyEnv}='••••••••••••'`

export function llmKeyExportCommand(value: string) {
  return `export ${llmKeyEnv}=${shellQuote(value)}`
}

export function CommandBlock({
  text,
  label,
  dir,
  copyText,
}: {
  text: string
  label: string
  dir?: "ltr"
  copyText?: () => Promise<void>
}) {
  const { t } = useTranslation()
  const { showSuccess, showError } = useToast()
  async function copy() {
    try {
      await (copyText ? copyText() : copyPlainText(text))
      showSuccess(t("common.messages.copied"))
    } catch (error) {
      if (!isAbortError(error)) showError(t(credentialCopyErrorKey(error)))
    }
  }

  return (
    <div className="flex items-start rounded-md border border-border/50 bg-muted/40">
      <pre
        className="min-w-0 flex-1 overflow-x-auto py-2.5 pl-3 pr-2 font-mono text-xs leading-relaxed text-foreground [scrollbar-width:thin]"
        dir={dir}
      >
        <code>{text}</code>
      </pre>
      <div className="shrink-0 p-1">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-8 shrink-0 text-muted-foreground hover:text-foreground"
          aria-label={label}
          title={label}
          onClick={copy}
        >
          <Copy className="size-3.5" aria-hidden />
        </Button>
      </div>
    </div>
  )
}

export function GatewayUrlField({
  baseUrl,
  pending,
  failed,
  onRetry,
}: {
  baseUrl?: string
  pending: boolean
  failed: boolean
  onRetry: () => void
}) {
  const { t } = useTranslation()
  const { showSuccess, showError } = useToast()
  const inputId = useId()

  async function copyUrl() {
    if (!baseUrl) return
    try {
      await navigator.clipboard.writeText(baseUrl)
      showSuccess(t("common.messages.copied"))
    } catch {
      showError(t("common.messages.copyFailed"))
    }
  }

  return (
    <div className="min-w-0 space-y-1.5">
      <Label htmlFor={inputId} className="block">
        {t("models.dialog.baseUrl")}
      </Label>
      {baseUrl ? (
        <div className="flex h-10 min-w-0 items-center gap-1 rounded-md border border-input/80 bg-muted/20 px-2 focus-within:ring-1 focus-within:ring-ring">
          <input
            id={inputId}
            type="text"
            readOnly
            value={baseUrl}
            aria-label={t("models.dialog.baseUrl")}
            autoComplete="off"
            spellCheck={false}
            className="h-8 min-w-0 flex-1 cursor-text border-0 bg-transparent px-1 font-mono text-sm text-foreground outline-none"
          />
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-8 shrink-0 text-muted-foreground hover:text-foreground"
            aria-label={t("models.dialog.copyUrl")}
            title={t("models.dialog.copyUrl")}
            onClick={() => void copyUrl()}
          >
            <Copy className="size-4" aria-hidden />
          </Button>
        </div>
      ) : pending ? (
        <p role="status" className="flex h-10 items-center text-sm text-muted-foreground">{t("common.loading")}</p>
      ) : failed ? (
        <div className="space-y-2" role="alert">
          <p className="text-sm text-destructive">{t("models.dialog.gatewayUnavailable")}</p>
          <Button type="button" variant="outline" size="sm" onClick={onRetry}>
            {t("models.retry")}
          </Button>
        </div>
      ) : null}
    </div>
  )
}

export function LlmKeyQuickstart({
  baseUrl,
  pending,
  failed,
  onRetry,
  modelSlug,
  prompt,
  copyKey,
  visibleKey,
}: {
  baseUrl?: string
  pending: boolean
  failed: boolean
  onRetry: () => void
  modelSlug?: string
  prompt: string
  copyKey: (format: (value: string) => string) => Promise<void>
  visibleKey: string | null
}) {
  const { t } = useTranslation()
  const command = baseUrl && modelSlug
    ? chatCompletionsCurl(baseUrl, modelSlug, prompt)
    : null

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-col gap-2.5">
      <h3 className="flex h-6 shrink-0 items-center text-sm font-semibold text-foreground">
        {t("quickStart.terminal")}
      </h3>
      <CommandBlock
        text={visibleKey === null ? maskedLlmKeyExport : llmKeyExportCommand(visibleKey)}
        label={t("models.dialog.copyExportWithKey")}
        copyText={() => copyKey(llmKeyExportCommand)}
      />
      {command ? (
        <CommandBlock text={command} label={t("quickStart.copyCurl")} dir="ltr" />
      ) : pending ? (
        <p role="status" className="text-sm text-muted-foreground">{t("common.loading")}</p>
      ) : (
        <div className="space-y-2" role="alert">
          <p className="text-sm text-destructive">
            {t(baseUrl ? "quickStart.noExampleModel" : "models.dialog.gatewayUnavailable")}
          </p>
          {!baseUrl && failed ? (
            <Button type="button" variant="outline" size="sm" onClick={onRetry}>
              {t("models.retry")}
            </Button>
          ) : null}
        </div>
      )}
    </div>
  )
}
