import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { Checkbox, cn } from "@sb0rka/ui"
import type { LLMModel } from "../api"
import {
  formatModelPrice,
  formatTokenCount,
  modelDisplayName,
  type ModelCapability,
  type ModelCurrency,
} from "../models-utils"
import { DatasheetDetails } from "./models-table-details"
import {
  CapabilityIcons,
  ExpandControl,
  ModelIdentity,
  type ModelsTableSelection,
} from "./models-table-cells"

export function ModelsTableMobile({
  models,
  expandedIds,
  onToggleExpanded,
  selection,
  labels,
  currency,
  layout,
  maxHeightClassName,
  flush = false,
}: {
  models: LLMModel[]
  expandedIds: ReadonlySet<string>
  onToggleExpanded: (id: string) => void
  selection?: ModelsTableSelection
  labels: Record<ModelCapability, string>
  currency: ModelCurrency
  layout: "fill" | "auto"
  maxHeightClassName?: string
  flush?: boolean
}) {
  const { t } = useTranslation()
  const bounded = layout === "auto" && Boolean(maxHeightClassName)

  function setModelSelected(id: string, selected: boolean) {
    if (!selection) return
    const next = new Set(selection.selectedIds)
    if (selected) next.add(id)
    else next.delete(id)
    selection.onChange(next)
  }

  const rows = models.length === 0 ? (
    <p className={cn("py-8 text-xs text-muted-foreground", flush ? "px-0" : "px-4")}>{t("models.emptyFiltered")}</p>
  ) : (
    models.map((model, index) => {
      const expanded = expandedIds.has(model.id)
      const name = modelDisplayName(model)
      const detailsId = `model-details-mobile-${model.id}`
      return (
        <div key={model.id} className={cn(index < models.length - 1 && "border-b border-border")}>
          <div
            className={cn(
              "group flex min-h-12 cursor-pointer items-start gap-3 py-3 hover:bg-muted",
              flush ? "px-0" : "px-4",
              expanded && "bg-muted/25",
            )}
            onClick={() => onToggleExpanded(model.id)}
          >
            {selection ? (
              <div
                className="pt-0.5"
                onClick={(event) => event.stopPropagation()}
                onKeyDown={(event) => event.stopPropagation()}
              >
                <Checkbox
                  checked={selection.selectedIds.has(model.id)}
                  aria-label={t("models.selectModel", { name })}
                  onCheckedChange={(value) => setModelSelected(model.id, value === true)}
                />
              </div>
            ) : null}
            <div className="min-w-0 flex-1">
              <ModelIdentity model={model} name={name} />
              <p className="mt-1 font-mono text-xs tabular-nums text-muted-foreground">
                {formatTokenCount(model.specifications?.limit?.context) ?? t("common.notAvailable")}
                {" · "}
                {formatModelPrice(model.pricing?.input_per_1m, currency) ?? t("common.notAvailable")}
                {" / "}
                {formatModelPrice(model.pricing?.output_per_1m, currency) ?? t("common.notAvailable")}
              </p>
              <div className="mt-2">
                <CapabilityIcons model={model} labels={labels} />
              </div>
            </div>
            <ExpandControl
              expanded={expanded}
              name={name}
              detailsId={detailsId}
              onToggle={() => onToggleExpanded(model.id)}
            />
          </div>
          {expanded ? (
            <DatasheetDetails model={model} detailsId={detailsId} hasLeadingColumn={Boolean(selection)} flush={flush} />
          ) : null}
        </div>
      )
    })
  )

  return (
    <div className={cn("flex min-w-0 flex-col md:hidden", layout === "fill" && "h-0 min-h-0 flex-1")}>
      <MobileScroller scrollable={layout === "fill" || bounded} layout={layout} maxHeightClassName={maxHeightClassName}>
        {rows}
      </MobileScroller>
    </div>
  )
}

function MobileScroller({
  scrollable,
  layout,
  maxHeightClassName,
  children,
}: {
  scrollable: boolean
  layout: "fill" | "auto"
  maxHeightClassName?: string
  children: ReactNode
}) {
  // The page scroller forces every nested ScrollArea's inner wrapper to
  // display:flex, which is a row. One column keeps each model on its own line.
  const column = <div className="flex w-full min-w-0 flex-col">{children}</div>
  if (!scrollable) return column
  return (
    <div
      className={cn(
        "overflow-x-hidden overflow-y-auto",
        layout === "fill" ? "h-0 min-h-0 flex-1" : maxHeightClassName,
      )}
    >
      {column}
    </div>
  )
}
