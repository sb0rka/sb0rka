import { useId, useState } from "react"
import { useTranslation } from "react-i18next"
import { ArrowUpDown, Check, ChevronDown, Search } from "lucide-react"
import {
  Button,
  cn,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Input,
  SearchField,
} from "@sb0rka/ui"
import {
  MODEL_CAPABILITIES,
  type ModelCapability,
  type ModelSort,
  type ModelSortColumn,
} from "../models-utils"
import { CAPABILITY_ICONS } from "./models-table-capabilities"
import type { ModelsTableSelection } from "./models-table-cells"

export type ModelsTableScope = "all" | "selected" | "notAllowed"

export function ModelsTableToolbar({
  filterable,
  selection,
  capabilities,
  onToggleCapability,
  sort,
  onSort,
  onSelectAll,
  total,
  selectedCount,
  labels,
  searchable,
  pageSearch = false,
  query,
  onQueryChange,
  scopeFilter,
  scope,
  onScopeChange,
  scopeCounts,
  flush = false,
}: {
  filterable: boolean
  selection?: ModelsTableSelection
  capabilities: ModelCapability[]
  onToggleCapability: (capability: ModelCapability) => void
  sort: ModelSort
  onSort: (column: ModelSortColumn) => void
  onSelectAll: () => void
  total: number
  selectedCount: number
  labels: Record<ModelCapability, string>
  searchable: boolean
  pageSearch?: boolean
  query: string
  onQueryChange: (value: string) => void
  scopeFilter: boolean
  scope: ModelsTableScope
  onScopeChange: (scope: ModelsTableScope) => void
  scopeCounts: Record<ModelsTableScope, number>
  flush?: boolean
}) {
  const { t } = useTranslation()
  const [capabilitiesOpen, setCapabilitiesOpen] = useState(false)
  const capabilitiesPanelId = useId()
  const selectionLabel = selectedCount === 0
    ? t("models.selection.none")
    : selectedCount === total
      ? t("models.selection.all", { total })
      : t("models.selection.some", { count: selectedCount, total })
  const scopeOptions: ModelsTableScope[] = ["all", "selected", "notAllowed"]
  const filtersVisible = filterable || scopeFilter
  const selectionBesideSearch = searchable && Boolean(selection)

  function renderSelectionStatus() {
    if (!selection) return null
    return (
      <div className="flex items-center gap-1 text-sm text-muted-foreground">
        <span aria-live="polite" className="tabular-nums">{selectionLabel}</span>
        <span aria-hidden>·</span>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-auto px-1 py-0 text-sm"
          onClick={selectedCount === 0 ? onSelectAll : () => selection.onChange(new Set())}
        >
          {t(selectedCount === 0 ? "models.selectAllModels" : "models.clearSelection")}
        </Button>
      </div>
    )
  }

  function renderMobileSelection() {
    if (!selection) return null
    const clear = selectedCount > 0
    return (
      <div className="ml-auto flex shrink-0 items-center gap-0.5 md:hidden">
        <span className="sr-only" aria-live="polite">{selectionLabel}</span>
        <span aria-hidden className="font-mono text-xs tabular-nums text-muted-foreground">
          {selectedCount}/{total}
        </span>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-8 px-1.5 text-xs text-muted-foreground"
          aria-label={t(clear ? "models.clearSelection" : "models.selectAllModels")}
          onClick={clear ? () => selection.onChange(new Set()) : onSelectAll}
        >
          {t(clear ? "models.clearSelectionShort" : "models.selectAllShort")}
        </Button>
      </div>
    )
  }

  function renderCapabilityChips(className: string) {
    return (
      <div role="group" aria-label={t("models.filtersLabel")} className={className}>
        {MODEL_CAPABILITIES.map((capability) => {
          const pressed = capabilities.includes(capability)
          const Icon = CAPABILITY_ICONS[capability]
          return (
            <div
              key={capability}
              tabIndex={0}
              aria-pressed={pressed}
              onClick={() => onToggleCapability(capability)}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault()
                  onToggleCapability(capability)
                }
              }}
              className={cn(
                "inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-border px-2.5 py-1 text-xs font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring",
                pressed && "border-foreground/50 bg-secondary text-foreground",
              )}
            >
              <Icon className="size-3.5" aria-hidden />
              {labels[capability]}
            </div>
          )
        })}
      </div>
    )
  }

  const sortMenu = (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="outline" size="sm" className="shrink-0 md:hidden">
          <ArrowUpDown className="mr-2 size-4" aria-hidden />
          {t(`models.sort.${sort.column}`)}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {(["name", "context", "inputPrice", "outputPrice"] as const).map((column) => (
          <DropdownMenuItem key={column} className="gap-2" onSelect={() => onSort(column)}>
            <span className="flex-1">{t(`models.sort.${column}`)}</span>
            {sort.column === column ? <Check className="size-4 text-muted-foreground" aria-hidden /> : null}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )

  return (
    <div className={cn(
      "flex shrink-0 flex-col gap-3 md:p-6 md:pb-4",
      flush ? "px-0 pb-3 pt-0" : "px-4 py-3",
    )}>
      {pageSearch ? <SearchField variant="inline" className="md:hidden" /> : null}
      {searchable ? (
        <div className="flex flex-col gap-2 md:flex-row md:flex-wrap md:items-center md:gap-x-3 md:gap-y-2">
          <div className="relative w-full md:max-w-96">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <Input
              value={query}
              onChange={(event) => onQueryChange(event.target.value)}
              placeholder={t("models.searchPlaceholder")}
              aria-label={t("models.searchPlaceholder")}
              autoComplete="off"
              spellCheck={false}
              className="h-9 w-full pl-8 pr-8"
            />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              disabled={!query}
              className="absolute right-1 top-1/2 z-10 h-7 w-7 -translate-y-1/2 text-base leading-none text-muted-foreground hover:text-foreground disabled:text-muted-foreground/35 disabled:opacity-100"
              aria-label={t("models.clearSearch")}
              onClick={() => onQueryChange("")}
            >
              <span aria-hidden>×</span>
            </Button>
          </div>
          {selectionBesideSearch ? (
            <div className="ml-auto hidden shrink-0 md:flex">{renderSelectionStatus()}</div>
          ) : null}
          {filtersVisible ? null : <div className="flex justify-end md:ml-auto">{sortMenu}</div>}
        </div>
      ) : null}
      {filtersVisible || !searchable ? (
        <div className={cn(
          "flex items-center gap-2 md:flex-wrap md:gap-x-4 md:gap-y-2",
          scopeFilter && "max-md:flex-wrap",
        )}>
          <div className={cn(
            "min-w-0 items-center gap-2 md:flex md:flex-1 md:flex-wrap md:gap-6",
            scopeFilter ? "flex max-md:basis-full" : "hidden",
          )}>
            {scopeFilter ? (
              <div
                role="group"
                aria-label={t("models.scopeLabel")}
                className="order-2 flex shrink-0 items-center gap-1 rounded-full border border-border p-0.5 max-md:max-w-full max-md:flex-wrap max-md:rounded-lg"
              >
                {scopeOptions.map((option) => {
                  const pressed = scope === option
                  const count = scopeCounts[option]
                  return (
                    <div
                      key={option}
                      tabIndex={0}
                      aria-pressed={pressed}
                      onClick={() => onScopeChange(option)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault()
                          onScopeChange(option)
                        }
                      }}
                      className={cn(
                        "inline-flex cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring",
                        pressed && "bg-secondary text-foreground",
                      )}
                    >
                      {t(`models.scope.${option}`)}
                      <span className="tabular-nums text-muted-foreground">{count}</span>
                    </div>
                  )
                })}
              </div>
            ) : null}
            {filterable ? renderCapabilityChips("order-1 hidden shrink-0 flex-nowrap gap-2 md:flex md:flex-wrap") : null}
          </div>
          <div className={cn(
            "flex shrink-0 items-center gap-2 md:ml-auto",
            scopeFilter && "max-md:max-w-full max-md:flex-wrap",
          )}>
            {filterable ? (
              <div
                tabIndex={0}
                aria-expanded={capabilitiesOpen}
                aria-controls={capabilitiesPanelId}
                onClick={() => setCapabilitiesOpen((open) => !open)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault()
                    setCapabilitiesOpen((open) => !open)
                  }
                }}
                className={cn(
                  "flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-md border border-input px-3 text-xs font-medium outline-none hover:bg-accent hover:text-accent-foreground focus-visible:ring-1 focus-visible:ring-ring md:hidden",
                  capabilitiesOpen && "bg-accent text-accent-foreground",
                )}
              >
                <span>{t("models.filtersToggle")}</span>
                {capabilities.length > 0 ? (
                  <span className="tabular-nums">{capabilities.length}</span>
                ) : null}
                <ChevronDown className={cn("size-4 text-muted-foreground", capabilitiesOpen && "rotate-180")} aria-hidden />
              </div>
            ) : null}
            {selectionBesideSearch ? null : <div className="hidden md:flex">{renderSelectionStatus()}</div>}
            {sortMenu}
          </div>
          {renderMobileSelection()}
        </div>
      ) : null}
      {filterable ? (
        <div id={capabilitiesPanelId} className={cn("md:hidden", !capabilitiesOpen && "hidden")}>
          {renderCapabilityChips("flex flex-wrap gap-2")}
        </div>
      ) : null}
    </div>
  )
}
