import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from "react"
import { useMutation } from "@tanstack/react-query"
import { useTranslation } from "react-i18next"
import { ArrowUp, Check, ChevronDown, Search } from "lucide-react"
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
  const sendLabel = t("models.dialog.testSend")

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
      <h3 className="flex h-6 shrink-0 min-w-0 items-center text-sm font-semibold text-foreground">
        <span className="truncate">{t("models.dialog.testTitle")}</span>
      </h3>

      <div className="flex min-h-[240px] w-full min-w-0 flex-1 flex-col overflow-hidden rounded-xl border border-border/80 bg-muted/25 dark:bg-background">
        {/* Out of flow so the reply scrolls inside the column instead of growing the dialog. */}
        <div className="relative min-h-24 w-full min-w-0 flex-1 basis-0">
          {mutation.isPending ? (
            <p
              role="status"
              className="absolute inset-x-0 top-0 px-3.5 py-3 text-sm text-muted-foreground motion-safe:animate-pulse"
            >
              {t("models.dialog.testThinking")}
            </p>
          ) : mutation.isError && !isAbortedError ? (
            <div className="absolute inset-0 overflow-y-auto overscroll-contain p-3">
              <div
                role="alert"
                className="rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2.5 text-sm text-destructive [overflow-wrap:anywhere]"
              >
                {mutation.error.message || t("models.dialog.testError")}
              </div>
            </div>
          ) : reply ? (
            <div className="absolute inset-0 overflow-y-auto overscroll-contain px-3.5 py-3">
              <p className="whitespace-pre-wrap text-sm leading-relaxed text-foreground [overflow-wrap:anywhere]">
                {reply.response.text}
              </p>
            </div>
          ) : null}
        </div>

        <div className="shrink-0 px-2.5 pb-2.5">
          {reply ? (
            <div className="mx-2.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 rounded-t-lg border border-b-0 border-border/70 bg-muted/50 px-2.5 py-1 text-[11px] text-muted-foreground dark:bg-muted/25">
              <span className="min-w-0 truncate font-medium text-foreground/85">
                {reply.modelLabel}
              </span>
              <span className="shrink-0 font-mono tabular-nums">
                {t("models.dialog.testLatency", { ms: reply.response.latencyMs })}
                {reply.response.usage?.totalTokens
                  ? ` · ${t("models.dialog.testTokens", { count: reply.response.usage.totalTokens })}`
                  : ""}
                {replyCost ? ` · ${replyCost}` : ""}
              </span>
            </div>
          ) : null}

          <form
            onSubmit={handleSubmit}
            autoComplete="off"
            className="relative rounded-[14px] border border-border bg-card shadow-sm transition-colors focus-within:border-ring/80 dark:border-border/90 dark:bg-muted/35"
          >
            <div className="flex flex-col gap-2 px-3 py-2">
              <Label htmlFor="llm-key-test-prompt" className="sr-only">
                {t("models.dialog.testPromptLabel")}
              </Label>
              <textarea
                id="llm-key-test-prompt"
                rows={1}
                value={prompt}
                disabled={mutation.isPending || !baseUrl}
                placeholder={t("models.dialog.testPromptPlaceholder")}
                onKeyDown={handlePromptKeyDown}
                onChange={(event) => onPromptChange(event.target.value)}
                className="block h-5 w-full resize-none overflow-y-auto border-0 bg-transparent p-0 text-sm leading-5 text-foreground placeholder:text-muted-foreground/75 focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
              />
              <div className="flex h-5 min-w-0 items-center pr-8">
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
            </div>
            <Button
              type="submit"
              size="icon"
              className="absolute bottom-1 right-2 size-7 rounded-full"
              disabled={!canSend}
              aria-label={sendLabel}
              title={sendLabel}
            >
              <ArrowUp className="size-4" aria-hidden />
            </Button>
          </form>
        </div>
      </div>
    </div>
  )
}
