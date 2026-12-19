import { useMemo, useState } from "react"
import { useTranslation } from "react-i18next"
import { Button, cn, useSearchByName, useSearchQuery, useSearchRegistration } from "@sb0rka/ui"
import type { LLMModel } from "../api"
import {
  defaultSortDirection,
  filterModels,
  filterModelsByQuery,
  modelCurrency,
  modelDisplayName,
  sortModels,
  type ModelCapability,
  type ModelSort,
  type ModelSortColumn,
} from "../models-utils"
import { useCapabilityLabels } from "./models-table-capabilities"
import { type ModelsTableSelection } from "./models-table-cells"
import { ModelsTableDesktop } from "./models-table-desktop"
import { ModelsTableFrame, ModelsTableHeader } from "./models-table-frame"
import { ModelsTableMobile } from "./models-table-mobile"
import { ModelsTableToolbar, type ModelsTableScope } from "./models-table-toolbar"

export type { ModelsTableSelection }

export interface ModelsTableProps {
  models: LLMModel[]
  isLoading?: boolean
  isError?: boolean
  onRetry?: () => void
  emptyMessage?: string
  selection?: ModelsTableSelection
  filterable?: boolean
  searchable?: boolean
  /** Header search filters this catalog by display name. */
  pageSearch?: boolean
  scopeFilter?: boolean
  /** Models the server currently allows. The Allowed / Not allowed filter uses this, not the checkbox draft. */
  allowedIds?: ReadonlySet<string>
  layout?: "fill" | "auto"
  maxHeightClassName?: string
  className?: string
  /** Phone catalog sits on the page inset, so the card frame and its inner padding go away. */
  flush?: boolean
}

export function ModelsTable({
  models,
  isLoading = false,
  isError = false,
  onRetry,
  emptyMessage,
  selection,
  filterable = false,
  searchable = false,
  pageSearch = false,
  scopeFilter = false,
  allowedIds,
  layout = "auto",
  maxHeightClassName,
  className,
  flush = false,
}: ModelsTableProps) {
  const { t, i18n } = useTranslation()
  useSearchRegistration(
    pageSearch
      ? {
          placeholder: t("models.searchByName"),
          label: t("models.searchByName"),
          clearLabel: t("common.a11y.clearSearch"),
        }
      : null,
  )
  const labels = useCapabilityLabels()
  const [capabilities, setCapabilities] = useState<ModelCapability[]>([])
  const [sort, setSort] = useState<ModelSort>({ column: "name", direction: "asc" })
  const [expandedIds, setExpandedIds] = useState<ReadonlySet<string>>(() => new Set())
  const [scope, setScope] = useState<ModelsTableScope>(scopeFilter ? "selected" : "all")
  const currentScope = scopeFilter ? scope : "all"
  const currency = modelCurrency(i18n.language)
  const scoped = useMemo(() => {
    if (currentScope === "all" || !allowedIds) return models
    return models.filter((model) => {
      const allowed = allowedIds.has(model.id)
      return currentScope === "selected" ? allowed : !allowed
    })
  }, [allowedIds, currentScope, models])
  const query = useSearchQuery()
  const named = useSearchByName(scoped, (model) => [modelDisplayName(model), model.slug])
  const searched = useMemo(
    () => (pageSearch ? named : searchable ? filterModelsByQuery(scoped, query, i18n.language) : scoped),
    [pageSearch, named, searchable, scoped, query, i18n.language],
  )
  const filtered = useMemo(
    () => (filterable ? filterModels(searched, capabilities) : searched),
    [filterable, searched, capabilities],
  )
  const sorted = useMemo(
    () => sortModels(filtered, sort, currency, i18n.language),
    [filtered, sort, currency, i18n.language],
  )
  const selectedCount = selection
    ? models.filter((model) => selection.selectedIds.has(model.id)).length
    : 0
  const allowedCount = allowedIds
    ? models.filter((model) => allowedIds.has(model.id)).length
    : 0

  function handleSort(column: ModelSortColumn) {
    setSort((current) => {
      if (current.column === column) {
        return { column, direction: current.direction === "asc" ? "desc" : "asc" }
      }
      return { column, direction: defaultSortDirection(column) }
    })
  }

  function toggleCapability(capability: ModelCapability) {
    setCapabilities((current) =>
      current.includes(capability)
        ? current.filter((item) => item !== capability)
        : [...current, capability],
    )
  }

  function toggleExpanded(id: string) {
    setExpandedIds((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  // Union rather than replace: with search or capability filters active, a
  // replace would silently drop models the user allowed outside the view.
  // Views without those controls keep the original replace-all semantics.
  function selectAll() {
    if (!selection) return
    const narrowed = (pageSearch && query.trim().length > 0) || (!pageSearch && searchable) || scopeFilter
    const next = new Set(narrowed ? selection.selectedIds : [])
    for (const model of narrowed ? sorted : models) next.add(model.id)
    selection.onChange(next)
  }

  const inset = flush ? "py-6 md:p-6" : "p-6"

  if (isLoading) {
    return (
      <p role="status" className={cn(inset, "text-sm text-muted-foreground", className)}>
        {t("common.loading")}
      </p>
    )
  }

  if (isError) {
    return (
      <div role="alert" className={cn("flex flex-col items-start gap-3", inset, className)}>
        <p className="text-sm text-destructive">{t("models.loadError")}</p>
        {onRetry ? (
          <Button type="button" variant="outline" onClick={onRetry}>
            {t("models.retry")}
          </Button>
        ) : null}
      </div>
    )
  }

  if (models.length === 0) {
    return (
      <p className={cn(inset, "text-sm text-muted-foreground", className)}>
        {emptyMessage ?? t("models.empty")}
      </p>
    )
  }

  return (
    <ModelsTableFrame layout={layout} className={className}>
      {filterable || selection || searchable || scopeFilter ? (
        <ModelsTableHeader>
          <ModelsTableToolbar
            filterable={filterable}
            selection={selection}
            capabilities={capabilities}
            onToggleCapability={toggleCapability}
            sort={sort}
            onSort={handleSort}
            onSelectAll={selectAll}
            total={models.length}
            selectedCount={selectedCount}
            labels={labels}
            searchable={searchable}
            pageSearch={pageSearch}
            scopeFilter={scopeFilter}
            scope={currentScope}
            onScopeChange={setScope}
            scopeCounts={{
              all: models.length,
              selected: allowedCount,
              notAllowed: models.length - allowedCount,
            }}
            flush={flush}
          />
        </ModelsTableHeader>
      ) : null}
      <div
        className={cn(
          "flex min-w-0 flex-col overflow-hidden md:px-6 md:pb-6",
          !flush && "pb-6",
          layout === "fill" && "h-0 min-h-0 flex-1",
        )}
      >
        <ModelsTableMobile
          models={sorted}
          expandedIds={expandedIds}
          onToggleExpanded={toggleExpanded}
          selection={selection}
          labels={labels}
          currency={currency}
          layout={layout}
          maxHeightClassName={maxHeightClassName}
          flush={flush}
        />
        <ModelsTableDesktop
          models={sorted}
          sort={sort}
          onSort={handleSort}
          expandedIds={expandedIds}
          onToggleExpanded={toggleExpanded}
          selection={selection}
          labels={labels}
          currency={currency}
          layout={layout}
          maxHeightClassName={maxHeightClassName}
        />
      </div>
    </ModelsTableFrame>
  )
}
