import type { LLMModel, LLMMoneyAmounts, OpenAiRequestUsage } from "./api"

export const MODEL_CAPABILITIES = ["reasoning", "toolCall", "vision", "attachment"] as const

export type ModelCapability = (typeof MODEL_CAPABILITIES)[number]

export type ModelSortColumn = "name" | "context" | "inputPrice" | "outputPrice"

export type SortDirection = "asc" | "desc"

export interface ModelSort {
  column: ModelSortColumn
  direction: SortDirection
}

export type ModelCurrency = "RUB" | "USD"

type PriceField = "input_per_1m" | "output_per_1m" | "cached_input_per_1m" | "request_fee"

export function modelCurrency(language: string): ModelCurrency {
  return language.startsWith("ru") ? "RUB" : "USD"
}

export function modelDisplayName(model: LLMModel): string {
  const name = model.name?.trim()
  return name || model.slug
}

export function modelDescription(model: LLMModel, language: string): string {
  const ru = model.description_ru?.trim() ?? ""
  const en = model.description_en?.trim() ?? ""
  if (language.startsWith("ru")) return ru || en
  return en || ru
}

export function modelCapabilities(model: LLMModel): ModelCapability[] {
  const specs = model.specifications
  const capabilities: ModelCapability[] = []
  if (specs?.reasoning) capabilities.push("reasoning")
  if (specs?.tool_call) capabilities.push("toolCall")
  if (specs?.modalities?.input?.includes("image")) capabilities.push("vision")
  if (specs?.attachment) capabilities.push("attachment")
  return capabilities
}

export function defaultSortDirection(column: ModelSortColumn): SortDirection {
  return column === "context" ? "desc" : "asc"
}

function groupInteger(value: number): string {
  const sign = value < 0 ? "−" : ""
  const digits = Math.abs(Math.round(value)).toString()
  return sign + digits.replace(/\B(?=(\d{3})+(?!\d))/g, "\u202f")
}

// Catalog context windows are powers of 1024 (128K, 256K, 1M).
export function formatTokenCount(value: number | undefined): string | null {
  if (value == null || !Number.isFinite(value) || value < 0) return null
  const rounded = Math.round(value)
  const mib = 1024 * 1024
  if (rounded >= mib) return `${trimScaled(rounded / mib)}M`
  if (rounded >= 1024) return `${trimScaled(rounded / 1024)}K`
  return groupInteger(rounded)
}

export function formatExactTokens(value: number | undefined): string | null {
  if (value == null || !Number.isFinite(value) || value < 0) return null
  return groupInteger(value)
}

function trimScaled(value: number): string {
  if (Number.isInteger(value)) return groupInteger(value)
  return value.toFixed(1).replace(/\.0$/, "")
}

function groupWhole(whole: string): string {
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g, "\u202f")
}

function currencyDecimalSeparator(currency: ModelCurrency): string {
  return currency === "RUB" ? "," : "."
}

function formatRawAmount(raw: string | undefined, decimalSeparator: string): string | null {
  if (typeof raw !== "string" || raw.trim() === "") return null
  const trimmed = raw.trim()
  const match = trimmed.match(/^(-?)(\d+)(?:\.(\d+))?$/)
  if (!match) {
    const value = Number(trimmed)
    if (!Number.isFinite(value)) return null
    return groupInteger(value)
  }
  const sign = match[1] === "-" ? "−" : ""
  const whole = match[2].replace(/^0+(?=\d)/, "")
  const fraction = (match[3] ?? "").replace(/0+$/, "")
  const grouped = groupWhole(whole)
  if (!fraction) return `${sign}${grouped}`
  return `${sign}${grouped}${decimalSeparator}${fraction}`
}

function formatDisplayAmount(raw: string | undefined, decimalSeparator: string): string | null {
  if (typeof raw !== "string" || raw.trim() === "") return null
  const value = Number(raw.trim())
  if (!Number.isFinite(value)) return null
  if (value === 0) return "0"
  const sign = value < 0 ? "−" : ""
  const abs = Math.abs(value)
  if (Number.isInteger(abs)) return `${sign}${groupWhole(abs.toString())}`
  if (abs >= 0.01) {
    const [whole, fraction] = abs.toFixed(2).split(".")
    return `${sign}${groupWhole(whole)}${decimalSeparator}${fraction}`
  }
  const small = abs.toFixed(4).replace(/0+$/, "").replace(/\.$/, "")
  if (Number(small) > 0) {
    const [whole, fraction] = small.split(".")
    return fraction ? `${sign}${groupWhole(whole)}${decimalSeparator}${fraction}` : `${sign}${groupWhole(whole)}`
  }
  return formatRawAmount(raw, decimalSeparator)
}

function withCurrencySign(text: string, currency: ModelCurrency): string {
  if (currency === "USD") {
    if (text.startsWith("−")) return `−$${text.slice(1)}`
    return `$${text}`
  }
  return `${text}\u00a0₽`
}

export function modelPriceAmount(
  model: LLMModel,
  field: PriceField,
  currency: ModelCurrency,
): number | null {
  const raw = model.pricing?.[field]?.[currency]
  if (typeof raw !== "string" || raw.trim() === "") return null
  const value = Number(raw)
  return Number.isFinite(value) ? value : null
}

const priceSorts = {
  inputPriceAsc: { field: "input_per_1m", direction: "asc" },
  inputPriceDesc: { field: "input_per_1m", direction: "desc" },
  outputPriceAsc: { field: "output_per_1m", direction: "asc" },
  outputPriceDesc: { field: "output_per_1m", direction: "desc" },
} as const

export type ModelPriceSort = keyof typeof priceSorts
export const LLM_TEST_DEFAULT_SORT = "outputPriceAsc"

function sortablePrice(model: LLMModel, field: "input_per_1m" | "output_per_1m", currency: ModelCurrency) {
  // A negative prompt rate marks the entire model as variably priced.
  const input = modelPriceAmount(model, "input_per_1m", currency)
  if (input != null && input < 0) return null
  if (field === "input_per_1m") return input
  const output = modelPriceAmount(model, field, currency)
  return output != null && output >= 0 ? output : null
}

export function compareModelPrices(
  left: LLMModel,
  right: LLMModel,
  currency: ModelCurrency,
  sort: ModelPriceSort,
): number {
  const { field, direction } = priceSorts[sort]
  return compareMissingLast(
    sortablePrice(left, field, currency),
    sortablePrice(right, field, currency),
    direction,
  ) || modelDisplayName(left).localeCompare(modelDisplayName(right))
}

// Integer percent off the input price. Zero or a higher cache price is not a discount.
export function cachedInputDiscountPercent(
  model: LLMModel,
  currency: ModelCurrency,
): number | null {
  const input = modelPriceAmount(model, "input_per_1m", currency)
  const cached = modelPriceAmount(model, "cached_input_per_1m", currency)
  if (input == null || cached == null || input <= 0 || cached < 0 || cached >= input) return null
  const percent = Math.round((1 - cached / input) * 100)
  return percent > 0 ? percent : null
}

export function formatModelPrice(
  amounts: LLMMoneyAmounts | undefined,
  currency: ModelCurrency,
): string | null {
  const text = formatDisplayAmount(amounts?.[currency], currencyDecimalSeparator(currency))
  if (!text) return null
  return withCurrencySign(text, currency)
}

export function formatExactModelPrice(
  amounts: LLMMoneyAmounts | undefined,
  currency: ModelCurrency,
): string | null {
  const text = formatRawAmount(amounts?.[currency], currencyDecimalSeparator(currency))
  if (!text) return null
  return withCurrencySign(text, currency)
}

function nonNegativeCount(value: number | undefined): number {
  if (value == null || !Number.isFinite(value) || value <= 0) return 0
  return value
}

// Chat completions report tokens, not the charge. Input totals already include
// cached tokens, unless the cache count is larger than the input total.
function billableTokens(usage: OpenAiRequestUsage): { fresh: number; cached: number; output: number } {
  const input = nonNegativeCount(usage.inputTokens)
  const reportedCached = nonNegativeCount(usage.cachedInputTokens)
  const cached = reportedCached > input ? reportedCached : Math.min(reportedCached, input)
  const fresh = reportedCached > input ? input : input - cached
  return { fresh, cached, output: nonNegativeCount(usage.outputTokens) }
}

function estimateModelRequestCost(
  model: LLMModel,
  usage: OpenAiRequestUsage,
  currency: ModelCurrency,
): number | null {
  const { fresh, cached, output } = billableTokens(usage)
  const inputRate = modelPriceAmount(model, "input_per_1m", currency)
  const outputRate = modelPriceAmount(model, "output_per_1m", currency)
  const cachedRate = modelPriceAmount(model, "cached_input_per_1m", currency)
  const fee = modelPriceAmount(model, "request_fee", currency)
  const cachedUnit = cachedRate ?? inputRate
  if (fresh > 0 && inputRate == null) return null
  if (cached > 0 && cachedUnit == null) return null
  if (output > 0 && outputRate == null) return null
  if (inputRate == null && outputRate == null && cachedRate == null && fee == null) return null

  const cost =
    (fresh * (inputRate ?? 0) + cached * (cachedUnit ?? 0) + output * (outputRate ?? 0)) / 1_000_000 +
    (fee ?? 0)
  if (!Number.isFinite(cost) || cost < 0) return null
  return cost
}

export function formatModelRequestCost(
  model: LLMModel,
  usage: OpenAiRequestUsage,
  language: string,
): string | null {
  const currency = modelCurrency(language)
  const amount = estimateModelRequestCost(model, usage, currency)
  if (amount == null) return null
  return new Intl.NumberFormat(language, {
    style: "currency",
    currency,
    maximumSignificantDigits: 3,
  }).format(amount)
}

// Catalogs run into hundreds of models, so a slug-only match hides entries users
// know by display name, and a name-only match hides entries users know by slug.
export function filterModelsByQuery(
  models: LLMModel[],
  query: string,
  language: string,
): LLMModel[] {
  const needle = query.trim().toLowerCase()
  if (!needle) return models
  return models.filter((model) =>
    [modelDisplayName(model), model.slug, modelDescription(model, language)].some((value) =>
      value.toLowerCase().includes(needle),
    ),
  )
}

export function filterModels(
  models: LLMModel[],
  capabilities: readonly ModelCapability[],
): LLMModel[] {
  if (capabilities.length === 0) return models
  return models.filter(model => {
    const present = new Set(modelCapabilities(model))
    return capabilities.every(capability => present.has(capability))
  })
}

export function sortModels(
  models: LLMModel[],
  sort: ModelSort,
  currency: ModelCurrency,
  language: string,
): LLMModel[] {
  const next = [...models]
  next.sort((left, right) => {
    const compared = compareModels(left, right, sort, currency, language)
    if (compared !== 0) return compared
    return left.slug.localeCompare(right.slug, undefined, { numeric: true, sensitivity: "base" })
  })
  return next
}

function compareModels(
  left: LLMModel,
  right: LLMModel,
  sort: ModelSort,
  currency: ModelCurrency,
  language: string,
): number {
  if (sort.column === "name") {
    const result = modelDisplayName(left).localeCompare(modelDisplayName(right), language, {
      numeric: true,
      sensitivity: "base",
    })
    return sort.direction === "asc" ? result : -result
  }
  if (sort.column === "context") {
    return compareMissingLast(
      left.specifications?.limit?.context,
      right.specifications?.limit?.context,
      sort.direction,
    )
  }
  const field = sort.column === "inputPrice" ? "input_per_1m" : "output_per_1m"
  return compareMissingLast(
    modelPriceAmount(left, field, currency),
    modelPriceAmount(right, field, currency),
    sort.direction,
  )
}

function compareMissingLast(
  left: number | null | undefined,
  right: number | null | undefined,
  direction: SortDirection,
): number {
  if (left == null || !Number.isFinite(left)) {
    return right == null || !Number.isFinite(right) ? 0 : 1
  }
  if (right == null || !Number.isFinite(right)) return -1
  const diff = left - right
  return direction === "asc" ? diff : -diff
}

export function shellQuote(value: string): string {
  return "'" + value.replaceAll("'", "'\\''") + "'"
}

export function chatCompletionsCurl(baseUrl: string, slug: string, message: string): string {
  const payload = JSON.stringify({ model: slug, messages: [{ role: "user", content: message }] }, null, 2)
  return [
    "curl " + shellQuote(baseUrl.replace(/\/+$/, "") + "/chat/completions"),
    "  -H \"Authorization: Bearer $SB0RKA_LLM_KEY\"",
    "  -H \"Content-Type: application/json\"",
    "  -d " + shellQuote(payload),
  ].join(" \\\n")
}
