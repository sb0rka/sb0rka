import { useEffect, useRef, type FormEvent, type KeyboardEvent } from "react"
import { useMutation } from "@tanstack/react-query"
import { useTranslation } from "react-i18next"
import { ArrowUp, Dice5 } from "lucide-react"
import { Button, cn, Label } from "@sb0rka/ui"
import {
  sendLlmTestMessage,
  type LLMModel,
  type LlmTestMessageResponse,
} from "../api"
import { pickLlmTestPrompt } from "../llm-test-prompts"
import { formatModelRequestCost, LLM_TEST_DEFAULT_SORT, modelDisplayName } from "../models-utils"
import { AiQueryChatModelSelector } from "./ai-query-chat-model-selector"

interface LlmKeyTestPanelProps {
  baseUrl?: string
  models: LLMModel[]
  selectedModel: LLMModel
  onSelectModel: (modelId: string) => void
  prompt: string
  onPromptChange: (prompt: string) => void
  resolveApiKey: () => Promise<string>
  showHeader?: boolean
}

interface TestResult {
  model: LLMModel
  modelLabel: string
  response: LlmTestMessageResponse
}

export function LlmKeyTestPanel({
  baseUrl,
  models,
  selectedModel,
  onSelectModel,
  prompt,
  onPromptChange,
  resolveApiKey,
  showHeader = true,
}: LlmKeyTestPanelProps) {
  const { t, i18n } = useTranslation()
  const abortRef = useRef<AbortController | null>(null)

  const mutation = useMutation<TestResult, Error, { model: LLMModel; message: string }>({
    retry: false,
    mutationFn: async ({ model, message }) => {
      if (!baseUrl) {
        throw new Error(t("models.dialog.gatewayUnavailable"))
      }
      abortRef.current?.abort()
      const controller = new AbortController()
      abortRef.current = controller

      const apiKey = await resolveApiKey()
      if (controller.signal.aborted) {
        throw new DOMException("Aborted", "AbortError")
      }
      const response = await sendLlmTestMessage({
        baseUrl,
        apiKey,
        model: model.slug,
        message,
        signal: controller.signal,
      })
      return {
        model,
        modelLabel: modelDisplayName(model),
        response,
      }
    },
  })

  useEffect(() => {
    return () => {
      abortRef.current?.abort()
    }
  }, [])

  const trimmedPrompt = prompt.trim()
  const promptDisabled = !baseUrl || mutation.isPending
  const canSend = !promptDisabled && trimmedPrompt.length > 0
  const isAbortedError = mutation.isError && mutation.error.name === "AbortError"
  const reply = mutation.isSuccess ? mutation.data : null
  const sendLabel = t("models.dialog.testSend")
  const randomPromptLabel = t("models.dialog.testRandomPrompt")

  function formatReplySummary({ model, modelLabel, response }: TestResult) {
    const { latencyMs, usage } = response
    const time = latencyMs < 1000
      ? t("models.dialog.testLatencyMs", { ms: latencyMs })
      : t("models.dialog.testLatencySeconds", { seconds: latencyMs / 1000 })
    const summary = { model: modelLabel, time }
    if (!usage) return t("models.dialog.testReplySummary", summary)

    const tokenUsage = t("models.dialog.testTokenUsage", { count: usage.totalTokens })
    const cost = formatModelRequestCost(model, usage, i18n.language)
    return cost
      ? t("models.dialog.testReplySummaryWithCost", { ...summary, tokenUsage, cost })
      : t("models.dialog.testReplySummaryWithTokens", { ...summary, tokenUsage })
  }

  function submitPrompt() {
    if (!canSend) return
    mutation.mutate({ model: selectedModel, message: trimmedPrompt })
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    submitPrompt()
  }

  function handlePromptKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault()
      submitPrompt()
    }
  }

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-col gap-2.5">
      {showHeader ? (
        <h3 className="flex h-6 shrink-0 min-w-0 items-center text-sm font-semibold text-foreground">
          <span className="truncate">{t("models.dialog.testTitle")}</span>
        </h3>
      ) : null}

      <div
        className={cn(
          "flex min-h-[240px] w-full min-w-0 flex-1 flex-col",
          "md:overflow-hidden md:rounded-md md:border md:border-[color-mix(in_srgb,var(--border)_80%,transparent)]",
          "md:bg-[color-mix(in_srgb,var(--muted)_25%,transparent)] md:dark:bg-background",
        )}
      >
        {/* Out of flow so the reply scrolls inside the column instead of growing the dialog. */}
        <div className="relative min-h-24 w-full min-w-0 flex-1 basis-0">
          {mutation.isPending ? (
            <p
              role="status"
              className="absolute inset-x-0 top-0 py-3 text-sm text-muted-foreground motion-safe:animate-pulse md:px-3.5"
            >
              {t("models.dialog.testThinking")}
            </p>
          ) : mutation.isError && !isAbortedError ? (
            <div className="absolute inset-0 overflow-y-auto overscroll-contain py-3 md:px-3">
              <div
                role="alert"
                className="rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2.5 text-sm text-destructive [overflow-wrap:anywhere]"
              >
                {mutation.error.message || t("models.dialog.testError")}
              </div>
            </div>
          ) : reply ? (
            <div className="absolute inset-0 overflow-y-auto overscroll-contain py-3 md:px-3.5">
              <p className="whitespace-pre-wrap text-sm leading-relaxed text-foreground [overflow-wrap:anywhere]">
                {reply.response.text}
              </p>
              <p className="mt-2 text-xs leading-relaxed text-muted-foreground [overflow-wrap:anywhere]">
                {formatReplySummary(reply)}
              </p>
            </div>
          ) : null}
        </div>

        <div className="shrink-0 md:px-2.5 md:pb-2.5">
          <form
            onSubmit={handleSubmit}
            autoComplete="off"
            className="rounded-[14px] border border-border bg-card shadow-sm transition-colors focus-within:border-ring/80 dark:border-border/90 dark:bg-muted/35"
          >
            <div className="flex flex-col gap-2 px-3 py-2">
              <Label htmlFor="llm-key-test-prompt" className="sr-only">
                {t("models.dialog.testPromptLabel")}
              </Label>
              <textarea
                id="llm-key-test-prompt"
                rows={3}
                value={prompt}
                disabled={promptDisabled}
                placeholder={t("models.dialog.testPromptPlaceholder")}
                onKeyDown={handlePromptKeyDown}
                onChange={(event) => onPromptChange(event.target.value)}
                className="block w-full resize-none overflow-y-auto border-0 bg-transparent p-0 text-sm leading-5 text-foreground placeholder:text-muted-foreground/75 focus:outline-none disabled:cursor-not-allowed disabled:opacity-60 md:h-10"
              />
              <div className="flex min-w-0 items-center gap-1">
                <div className="flex min-w-0 flex-1 items-center">
                  {models.length > 1 ? (
                    <AiQueryChatModelSelector
                      availableModels={models}
                      selectedModel={selectedModel.id}
                      compact
                      defaultSort={LLM_TEST_DEFAULT_SORT}
                      onModelSelect={onSelectModel}
                      disabled={mutation.isPending}
                    />
                  ) : (
                    <span className="min-w-0 truncate text-xs font-medium leading-5 text-muted-foreground">
                      {modelDisplayName(selectedModel)}
                    </span>
                  )}
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-7 shrink-0 rounded-full text-muted-foreground hover:text-foreground"
                  disabled={promptDisabled}
                  aria-label={randomPromptLabel}
                  title={randomPromptLabel}
                  onClick={() => onPromptChange(pickLlmTestPrompt(t, prompt))}
                >
                  <Dice5 className="size-4" aria-hidden />
                </Button>
                <Button
                  type="submit"
                  size="icon"
                  className="size-7 shrink-0 rounded-full"
                  disabled={!canSend}
                  aria-label={sendLabel}
                  title={sendLabel}
                >
                  <ArrowUp className="size-4" aria-hidden />
                </Button>
              </div>
            </div>
          </form>
        </div>
      </div>
    </div>
  )
}
