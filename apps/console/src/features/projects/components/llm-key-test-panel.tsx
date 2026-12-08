import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from "react"
import { useMutation } from "@tanstack/react-query"
import { useTranslation } from "react-i18next"
import { ArrowUp, Check, ChevronDown, Dice5, Search } from "lucide-react"
import {
  Button,
  cn,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Input,
  Label,
} from "@sb0rka/ui"
import {
  sendLlmTestMessage,
  type LLMModel,
  type LlmTestMessageResponse,
} from "../api"
import { pickLlmTestPrompt } from "../llm-test-prompts"
import { formatModelRequestCost, modelDisplayName } from "../models-utils"

// Below this count a plain list stays scannable; above it a picker without a
// filter becomes guesswork for keys allowed to call the whole catalog.
const SEARCH_THRESHOLD = 8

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

function ModelPicker({
  models,
  selectedModel,
  onSelectModel,
  disabled,
}: {
  models: LLMModel[]
  selectedModel: LLMModel
  onSelectModel: (modelId: string) => void
  disabled: boolean
}) {
  const { t } = useTranslation()
  const [search, setSearch] = useState("")
  const [open, setOpen] = useState(false)
  const searchable = models.length > SEARCH_THRESHOLD
  const visible = useMemo(() => {
    if (!searchable) return models
    const needle = search.trim().toLowerCase()
    if (!needle) return models
    return models.filter((model) =>
      [modelDisplayName(model), model.slug].some((value) => value.toLowerCase().includes(needle)),
    )
  }, [searchable, models, search])

  useEffect(() => {
    if (!open) setSearch("")
  }, [open])

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <div
          tabIndex={disabled ? -1 : 0}
          aria-disabled={disabled || undefined}
          aria-label={t("models.dialog.testModel")}
          className={cn(
            "-ml-1.5 inline-flex h-5 max-w-full cursor-pointer select-none items-center gap-1 rounded-md px-1.5 text-xs leading-5 text-muted-foreground outline-none transition-colors hover:bg-muted/70 hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring",
            open && "bg-muted/70 text-foreground",
            disabled && "pointer-events-none opacity-60",
          )}
        >
          <span className="min-w-0 truncate font-medium">
            {modelDisplayName(selectedModel)}
          </span>
          <ChevronDown
            className={cn("size-3.5 shrink-0 opacity-75 transition-transform", open && "rotate-180")}
            aria-hidden
          />
        </div>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        side="top"
        align="start"
        sideOffset={6}
        className="max-h-72 w-64 max-w-[calc(100vw-2rem)] overflow-y-auto"
      >
        {searchable ? (
          <div className="sticky top-0 z-10 -mx-1 -mt-1 mb-1 border-b border-border bg-card p-1">
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
                aria-hidden
              />
              <Input
                value={search}
                placeholder={t("models.dialog.testModelSearch")}
                aria-label={t("models.dialog.testModelSearch")}
                autoComplete="off"
                spellCheck={false}
                // Radix owns the menu's keystrokes for typeahead; typing here must
                // move focus through the list on arrow keys only.
                onKeyDown={(event) => event.stopPropagation()}
                onChange={(event) => setSearch(event.target.value)}
                className="h-8 pl-7 text-sm"
              />
            </div>
          </div>
        ) : null}
        {visible.length === 0 ? (
          <p className="px-2 py-2 text-sm text-muted-foreground">{t("models.emptyFiltered")}</p>
        ) : (
          visible.map((model) => {
            const isSelected = model.id === selectedModel.id
            const name = modelDisplayName(model)
            return (
              <DropdownMenuItem
                key={model.id}
                className={cn("gap-2", isSelected && "bg-accent font-medium text-accent-foreground")}
                onSelect={() => onSelectModel(model.id)}
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm">{name}</p>
                  {name !== model.slug ? (
                    <p className="truncate font-mono text-xs text-muted-foreground">{model.slug}</p>
                  ) : null}
                </div>
                {isSelected ? <Check className="size-4 shrink-0 text-muted-foreground" aria-hidden /> : null}
              </DropdownMenuItem>
            )
          })
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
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
                    <ModelPicker
                      models={models}
                      selectedModel={selectedModel}
                      onSelectModel={onSelectModel}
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
