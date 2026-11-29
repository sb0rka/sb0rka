import { useEffect, useMemo, useRef, useState, type FormEvent } from "react"
import { useMutation } from "@tanstack/react-query"
import { useTranslation } from "react-i18next"
import { Check, ChevronDown, Loader2, Search, Send } from "lucide-react"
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
          tabIndex={0}
          aria-label={t("models.dialog.testModel")}
          className={cn(
            "flex h-9 w-full cursor-pointer items-center gap-2 rounded-md border border-input/80 bg-muted/20 px-2.5 text-sm outline-none hover:bg-muted/40 focus-visible:ring-1 focus-visible:ring-ring",
            disabled && "pointer-events-none opacity-60",
          )}
        >
          <span className="min-w-0 flex-1 truncate font-medium">
            {modelDisplayName(selectedModel)}
          </span>
          <ChevronDown className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        </div>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        className="max-h-72 w-[var(--radix-dropdown-menu-trigger-width)] overflow-y-auto"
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
  const canSend = Boolean(baseUrl) && trimmedPrompt.length > 0 && !mutation.isPending
  const isAbortedError = mutation.isError && mutation.error.name === "AbortError"
  const reply = mutation.isSuccess ? mutation.data : null
  const replyCost = reply?.response.usage
    ? formatModelRequestCost(reply.model, reply.response.usage, i18n.language)
    : null

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (!canSend) return
    mutation.mutate({ model: selectedModel, message: trimmedPrompt })
  }

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-col gap-2.5">
      <h3 className="flex h-6 shrink-0 min-w-0 items-baseline gap-2 text-sm font-semibold text-foreground">
        <span className="shrink-0">{t("models.dialog.testTitle")}</span>
        {models.length === 1 ? (
          <span className="min-w-0 truncate font-normal text-muted-foreground">
            {modelDisplayName(selectedModel)}
          </span>
        ) : null}
      </h3>

      <form onSubmit={handleSubmit} autoComplete="off" className="shrink-0 space-y-2">
        {models.length > 1 ? (
          <div className="space-y-1">
            <p className="text-xs text-muted-foreground">{t("models.dialog.testModel")}</p>
            <ModelPicker
              models={models}
              selectedModel={selectedModel}
              onSelectModel={onSelectModel}
              disabled={mutation.isPending}
            />
          </div>
        ) : null}

        <div>
          <Label htmlFor="llm-key-test-prompt" className="sr-only">
            {t("models.dialog.testPromptLabel")}
          </Label>
          <div className="flex items-center gap-2">
            <Input
              id="llm-key-test-prompt"
              value={prompt}
              disabled={mutation.isPending || !baseUrl}
              placeholder={t("models.dialog.testPromptPlaceholder")}
              className="h-9 min-w-0 flex-1 border-input/80 bg-muted/20"
              onChange={(event) => onPromptChange(event.target.value)}
            />
            <Button type="submit" size="sm" className="h-9 shrink-0" disabled={!canSend}>
              {mutation.isPending ? (
                <Loader2 className="mr-2 size-4 animate-spin" aria-hidden />
              ) : (
                <Send className="mr-2 size-3.5" aria-hidden />
              )}
              {mutation.isPending ? t("models.dialog.testSending") : t("models.dialog.testSend")}
            </Button>
          </div>
        </div>
      </form>

      {/* Out of flow so the reply scrolls inside the column instead of growing the dialog. */}
      <div className="relative min-h-32 w-full min-w-0 flex-1 basis-0">
        {mutation.isPending ? (
          <div
            role="status"
            className="absolute inset-0 flex items-center justify-center gap-2 rounded-md border border-border/60 bg-muted/15 p-3 text-sm text-muted-foreground"
          >
            <Loader2 className="size-4 animate-spin" aria-hidden />
            <span>{t("models.dialog.testSending")}</span>
          </div>
        ) : mutation.isError && !isAbortedError ? (
          <div
            role="alert"
            className="absolute inset-0 overflow-y-auto overscroll-contain rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive [overflow-wrap:anywhere]"
          >
            {mutation.error.message || t("models.dialog.testError")}
          </div>
        ) : mutation.isSuccess ? (
          <div className="absolute inset-0 flex flex-col gap-1.5 overflow-hidden rounded-md border border-border/70 bg-muted/20 p-3">
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-2 gap-y-1 text-xs text-muted-foreground">
              <span className="min-w-0 font-medium text-foreground [overflow-wrap:anywhere]">
                {t("models.dialog.testReplyLabel")} · {mutation.data.modelLabel}
              </span>
              <span className="min-w-0 tabular-nums [overflow-wrap:anywhere]">
                {t("models.dialog.testLatency", { ms: mutation.data.response.latencyMs })}
                {mutation.data.response.usage?.totalTokens
                  ? ` · ${t("models.dialog.testTokens", { count: mutation.data.response.usage.totalTokens })}`
                  : ""}
                {replyCost ? ` · ${replyCost}` : ""}
              </span>
            </div>
            <p className="min-h-0 flex-1 overflow-y-auto overscroll-contain whitespace-pre-wrap text-sm leading-relaxed text-foreground [overflow-wrap:anywhere]">
              {mutation.data.response.text}
            </p>
          </div>
        ) : (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 rounded-md border border-dashed border-border/60 bg-muted/15 px-4 text-center">
            <p className="text-sm font-medium text-muted-foreground">
              {t("models.dialog.testEmptyTitle")}
            </p>
            <p className="max-w-xs text-xs text-muted-foreground/80">
              {t("models.dialog.testEmptyHint")}
            </p>
          </div>
        )}
      </div>
    </div>
  )
}
