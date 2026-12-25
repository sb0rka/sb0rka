import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import type { TFunction } from "i18next"
import { ArrowUpDown, Check, ChevronDown, RefreshCw, X } from "lucide-react"
import {
  Button,
  cn,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
  Input,
} from "@sb0rka/ui"
import type { LLMModel, LLMMoneyAmounts, OpenAiModelInfo } from "../api"
import {
  compareModelPrices,
  formatExactModelPrice,
  formatModelPrice,
  modelCurrency,
  modelDisplayName,
  type ModelCurrency,
  type ModelPriceSort,
} from "../models-utils"

type ModelSortKey = "name" | ModelPriceSort

type ModelOption = LLMModel & { currency: ModelCurrency }

// Avoid scientific notation and floating-point noise in the exact price tooltip.
const decimalPrice = new Intl.NumberFormat("en-US", {
  useGrouping: false,
  maximumSignificantDigits: 15,
})

function usdPerMillion(rate?: string): LLMMoneyAmounts | undefined {
  if (!rate?.trim()) return undefined
  const amount = Number(rate) * 1_000_000
  return Number.isFinite(amount) ? { USD: decimalPrice.format(amount) } : undefined
}

function toModelOption(model: LLMModel | OpenAiModelInfo, currency: ModelCurrency): ModelOption {
  if ("slug" in model) return { ...model, currency }

  // SQL Explorer providers quote USD per token, while catalog prices are per million.
  const { id, pricing } = model
  return {
    id,
    slug: id,
    currency: "USD",
    pricing: pricing ? {
      input_per_1m: usdPerMillion(pricing.prompt),
      output_per_1m: usdPerMillion(pricing.completion),
      cached_input_per_1m: usdPerMillion(pricing.input_cache_read),
    } : undefined,
  }
}

const MODEL_SORT_OPTIONS: readonly ModelSortKey[] = [
  "name",
  "inputPriceAsc",
  "inputPriceDesc",
  "outputPriceAsc",
  "outputPriceDesc",
] as const

function modelSortLabelKey(key: ModelSortKey): string {
  switch (key) {
    case "name":
      return "dataExplorer.aiChatMenuSortByName"
    case "inputPriceAsc":
      return "dataExplorer.aiChatMenuSortByPriceAsc"
    case "inputPriceDesc":
      return "dataExplorer.aiChatMenuSortByPriceDesc"
    case "outputPriceAsc":
      return "dataExplorer.aiChatMenuSortByOutputPriceAsc"
    case "outputPriceDesc":
      return "dataExplorer.aiChatMenuSortByOutputPriceDesc"
    default: {
      const _x: never = key
      return _x
    }
  }
}

function scrollElementIntoScrollParent(container: HTMLElement, element: HTMLElement): void {
  const containerRect = container.getBoundingClientRect()
  const elementRect = element.getBoundingClientRect()
  const relativeTop = elementRect.top - containerRect.top + container.scrollTop
  const relativeBottom = relativeTop + elementRect.height
  const viewTop = container.scrollTop
  const viewBottom = viewTop + container.clientHeight

  if (relativeTop < viewTop) {
    container.scrollTop = relativeTop
  } else if (relativeBottom > viewBottom) {
    container.scrollTop = relativeBottom - container.clientHeight
  }
}

const modelPriceColumnClass = "w-[4.75rem] shrink-0 text-right tabular-nums"

function pricingRateIndicator(
  model: ModelOption,
  field: "input_per_1m" | "output_per_1m" | "cached_input_per_1m",
  t: TFunction,
  exact = false,
): string {
  const { currency, pricing } = model
  if (field !== "cached_input_per_1m" && Number(pricing?.input_per_1m?.[currency]) < 0) return "~"
  if (Number(pricing?.[field]?.[currency]) < 0) return "~"
  const format = exact ? formatExactModelPrice : formatModelPrice
  return format(pricing?.[field], currency) ?? t("common.notAvailable")
}

function pricingHoverText(model: ModelOption, t: TFunction): string {
  if (!model.pricing) return model.slug
  const lines = [model.slug, ""]
  if (Number(model.pricing.input_per_1m?.[model.currency]) < 0) {
    lines.push(t("dataExplorer.aiChatMenuPricingVariable"))
  } else {
    lines.push(
      t("dataExplorer.aiChatMenuPricingInput", {
        value: pricingRateIndicator(model, "input_per_1m", t, true),
      }),
      t("dataExplorer.aiChatMenuPricingOutput", {
        value: pricingRateIndicator(model, "output_per_1m", t, true),
      }),
    )
  }
  if (model.pricing.cached_input_per_1m?.[model.currency]) {
    lines.push(
      t("dataExplorer.aiChatMenuPricingCacheRead", {
        value: pricingRateIndicator(model, "cached_input_per_1m", t, true),
      }),
    )
  }
  return lines.join("\n")
}

const aiChatMenuTriggerClass =
  "focus:outline-none focus-visible:outline-none focus-visible:ring-0 focus-visible:ring-offset-0"

export type AiQueryChatModelSelectorProps = {
  availableModels: LLMModel[] | OpenAiModelInfo[]
  selectedModel: string
  compact?: boolean
  defaultSort?: ModelSortKey
  disabled?: boolean
  modelsLoading?: boolean
  modelsRefreshing?: boolean
  modelsError?: boolean
  onModelSelect?: (model: string) => void
  onRefreshModels?: () => void
}

export function AiQueryChatModelSelector({
  availableModels,
  selectedModel,
  compact = false,
  defaultSort,
  disabled,
  modelsLoading,
  modelsRefreshing,
  modelsError,
  onModelSelect,
  onRefreshModels,
}: AiQueryChatModelSelectorProps) {
  const { t, i18n } = useTranslation()
  const currency = modelCurrency(i18n.language)
  const options = useMemo(
    () => availableModels.map((model) => toModelOption(model, currency)),
    [availableModels, currency],
  )
  const showPricingColumns = options.some(({ pricing, currency }) =>
    pricing?.input_per_1m?.[currency] || pricing?.output_per_1m?.[currency],
  )
  const [modelFilter, setModelFilter] = useState("")
  const [preferredSort, setPreferredSort] = useState<ModelSortKey>(
    defaultSort ?? (showPricingColumns ? "inputPriceAsc" : "name"),
  )
  const [modelMenuOpen, setModelMenuOpen] = useState(false)
  const modelListScrollRef = useRef<HTMLDivElement>(null)
  const selectedModelItemRef = useRef<HTMLDivElement>(null)
  const selected = options.find((model) => model.id === selectedModel)

  const modelSort = showPricingColumns ? preferredSort : "name"

  const filteredModels = useMemo(() => {
    const q = modelFilter.trim().toLowerCase()
    const filtered = options.filter(
      (model) => modelDisplayName(model).toLowerCase().includes(q) || model.slug.toLowerCase().includes(q),
    )
    if (modelSort === "name") {
      return filtered.sort((a, b) => modelDisplayName(a).localeCompare(modelDisplayName(b)))
    }
    return filtered.sort((a, b) => compareModelPrices(a, b, a.currency, modelSort))
  }, [options, modelFilter, modelSort])

  const scrollSelectedModelIntoView = useCallback(() => {
    const container = modelListScrollRef.current
    if (!container) return false
    const item =
      selectedModelItemRef.current ??
      container.querySelector<HTMLElement>('[data-model-selected="true"]')
    if (!item) return false
    scrollElementIntoScrollParent(container, item)
    return true
  }, [])

  const handleModelMenuOpenChange = useCallback(
    (open: boolean) => {
      setModelMenuOpen(open)
      if (!open) return
      const run = () => scrollSelectedModelIntoView()
      requestAnimationFrame(() => {
        if (!run()) requestAnimationFrame(run)
      })
    },
    [scrollSelectedModelIntoView],
  )

  useEffect(() => {
    if (!modelMenuOpen || modelsLoading) return
    const run = () => scrollSelectedModelIntoView()
    const id = requestAnimationFrame(() => {
      if (!run()) requestAnimationFrame(run)
    })
    return () => cancelAnimationFrame(id)
  }, [
    modelMenuOpen,
    modelsLoading,
    filteredModels,
    selectedModel,
    scrollSelectedModelIntoView,
  ])

  return (
    <DropdownMenu open={modelMenuOpen} onOpenChange={handleModelMenuOpenChange}>
      <DropdownMenuTrigger asChild disabled={disabled}>
        <Button
          type="button"
          variant="ghost"
          className={cn(
            "h-9 min-w-0 gap-1 rounded-md px-2 text-xs text-muted-foreground hover:text-foreground",
            compact
              ? "-ml-2 w-fit bg-transparent hover:bg-muted/50 data-[state=open]:bg-muted/50"
              : "w-full border border-border/60 bg-muted/20 hover:bg-muted/35",
          )}
          aria-label={t("dataExplorer.aiChatMenuGroupModel")}
        >
          <span className={cn("min-w-0 truncate text-left text-foreground", !compact && "flex-1")}>
            {selected ? modelDisplayName(selected) : selectedModel}
          </span>
          <ChevronDown className="h-3.5 w-3.5 shrink-0" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        collisionPadding={8}
        className="flex max-h-[min(70vh,32rem,var(--radix-dropdown-menu-content-available-height))] w-[var(--radix-dropdown-menu-trigger-width)] min-w-[min(24rem,calc(100vw-2rem))] flex-col overflow-hidden p-0"
      >
        <div className="flex shrink-0 items-center gap-1 border-b border-border p-1">
          <div className="relative min-w-0 flex-1">
            <Input
              value={modelFilter}
              onChange={(event) => setModelFilter(event.target.value)}
              onKeyDown={(event) => event.stopPropagation()}
              placeholder={t("dataExplorer.aiChatMenuFilterModels")}
              aria-label={t("dataExplorer.aiChatMenuFilterModels")}
              className="h-8 w-full pr-8"
            />
            {modelFilter.length > 0 ? (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className={cn(
                  "absolute right-0 top-0 h-8 w-8 shrink-0 text-muted-foreground hover:bg-transparent hover:text-foreground",
                  aiChatMenuTriggerClass,
                )}
                aria-label={t("dataExplorer.aiChatMenuClearFilter")}
                title={t("dataExplorer.aiChatMenuClearFilter")}
                onClick={(event) => {
                  event.preventDefault()
                  event.stopPropagation()
                  setModelFilter("")
                }}
              >
                <X className="h-3.5 w-3.5" aria-hidden />
              </Button>
            ) : null}
          </div>
          {onRefreshModels ? (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className={cn(
                "h-8 w-8 shrink-0 text-muted-foreground hover:bg-muted/50 hover:text-foreground",
                aiChatMenuTriggerClass,
              )}
              disabled={modelsLoading || modelsRefreshing}
              aria-label={t("dataExplorer.aiChatMenuRefreshModels")}
              title={t("dataExplorer.aiChatMenuRefreshModels")}
              onClick={(event) => {
                event.preventDefault()
                event.stopPropagation()
                onRefreshModels()
              }}
            >
              <RefreshCw
                className={cn("h-4 w-4", modelsRefreshing && "animate-spin")}
                aria-hidden
              />
            </Button>
          ) : null}
          {showPricingColumns ? (
            <DropdownMenuSub>
              <DropdownMenuSubTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className={cn(
                    "h-8 w-8 shrink-0 text-muted-foreground hover:bg-muted/50 hover:text-foreground data-[state=open]:bg-muted/50 data-[state=open]:text-foreground",
                    aiChatMenuTriggerClass,
                  )}
                  aria-label={t("dataExplorer.aiChatMenuSortLabel")}
                  title={t("dataExplorer.aiChatMenuSortLabel")}
                >
                  <ArrowUpDown className="h-4 w-4" aria-hidden />
                </Button>
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent>
                {MODEL_SORT_OPTIONS.map((key) => (
                  <DropdownMenuItem
                    key={key}
                    className="gap-2"
                    onSelect={(event) => {
                      event.preventDefault()
                      setPreferredSort(key)
                    }}
                  >
                    <span className="flex-1">{t(modelSortLabelKey(key))}</span>
                    {modelSort === key ? (
                      <Check className="h-4 w-4 shrink-0 text-muted-foreground" />
                    ) : null}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuSubContent>
            </DropdownMenuSub>
          ) : null}
        </div>
        {showPricingColumns ? (
          <div className="mb-1 flex shrink-0 items-center gap-2 border-b border-border px-3 py-1 text-xs text-muted-foreground">
            <span className="min-w-0 flex-1 truncate">{t("models.columns.model")}</span>
            <span className={modelPriceColumnClass}>{t("models.columns.input")}</span>
            <span className={modelPriceColumnClass}>{t("models.columns.output")}</span>
          </div>
        ) : null}
        <div
          ref={modelListScrollRef}
          className="min-h-0 overflow-y-auto px-1 pb-1"
        >
          {modelsLoading ? (
            <DropdownMenuItem disabled className="w-full">
              {t("dataExplorer.aiChatMenuModelsLoading")}
            </DropdownMenuItem>
          ) : null}
          {!modelsLoading && modelsError ? (
            <DropdownMenuItem disabled className="w-full">
              {t("dataExplorer.mobileAiModelsError")}
            </DropdownMenuItem>
          ) : null}
          {!modelsLoading && !modelsRefreshing && !modelsError && availableModels.length === 0 ? (
            <DropdownMenuItem disabled className="w-full">
              {t("dataExplorer.aiChatMenuModelsEmpty")}
            </DropdownMenuItem>
          ) : null}
          {!modelsLoading && availableModels.length > 0 && filteredModels.length === 0 ? (
            <DropdownMenuItem disabled className="w-full">
              {t("dataExplorer.aiChatMenuModelsNotFound")}
            </DropdownMenuItem>
          ) : null}
          {!modelsLoading
            ? filteredModels.map((model) => {
                const { id: modelId, slug } = model
                const label = modelDisplayName(model)
                return (
                  <DropdownMenuItem
                    key={modelId}
                    ref={selectedModel === modelId ? selectedModelItemRef : undefined}
                    className={cn(
                      "w-full gap-2",
                      selectedModel === modelId && "bg-accent font-medium text-accent-foreground",
                    )}
                    data-model-selected={
                      selectedModel === modelId ? "true" : undefined
                    }
                    aria-current={selectedModel === modelId ? "true" : undefined}
                    onSelect={() => onModelSelect?.(modelId)}
                  >
                    <span className="min-w-0 flex-1 truncate">
                      {label}
                      {slug !== label ? (
                        <span className="block truncate font-mono text-xs text-muted-foreground">{slug}</span>
                      ) : null}
                    </span>
                    {showPricingColumns ? (
                      <span className="group/price relative flex shrink-0 items-center gap-2">
                        <span className={cn(modelPriceColumnClass, "truncate text-xs")}>
                          {pricingRateIndicator(model, "input_per_1m", t)}
                        </span>
                        <span className={cn(modelPriceColumnClass, "truncate text-xs")}>
                          {pricingRateIndicator(model, "output_per_1m", t)}
                        </span>
                        <span className="pointer-events-none absolute right-0 top-full z-50 mt-1 hidden w-56 whitespace-pre-wrap rounded border border-border bg-popover p-2 text-[10px] leading-relaxed text-popover-foreground shadow-md group-hover/price:block">
                          {pricingHoverText(model, t)}
                        </span>
                      </span>
                    ) : null}
                  </DropdownMenuItem>
                )
              })
            : null}
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
