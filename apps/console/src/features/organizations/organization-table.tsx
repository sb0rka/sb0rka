import type { ReactNode, Ref } from "react"
import { Card, cn, ScrollArea } from "@sb0rka/ui"
import { SlideIn } from "@/components/motion/page-entrance"
import type { MemberTableTier } from "./use-member-table-layout"

interface OrganizationTableProps {
  label: string
  filter?: ReactNode
  headings: ReactNode
  children: ReactNode
  mobileList?: ReactNode
  emptyMessage?: string
  grouped?: boolean
  containerRef?: Ref<HTMLDivElement>
  layoutTier?: MemberTableTier
  spacious?: boolean
  fixedLayout?: boolean
  fitColumns?: boolean
}

export function OrganizationTable({
  label,
  filter,
  headings,
  children,
  mobileList,
  emptyMessage,
  grouped = false,
  containerRef,
  layoutTier,
  spacious = false,
  fixedLayout = false,
  fitColumns = false,
}: OrganizationTableProps) {
  const Viewport = grouped ? "div" : ScrollArea
  const hasMobileList = mobileList != null
  const flush = hasMobileList || layoutTier === "list"

  return (
    <div
      ref={containerRef}
      className={cn(
        "flex min-h-0 w-full min-w-0 flex-col",
        grouped ? "flex-initial" : "flex-1",
        fitColumns && "[container-type:inline-size]",
      )}
    >
      <SlideIn className={cn(
        "flex min-h-0 flex-col",
        fitColumns ? "w-full md:w-max md:max-w-full md:self-start" : "w-full",
        grouped ? "flex-initial" : "flex-1",
      )}>
        <Card className={cn(
          "flex min-h-0 flex-col overflow-hidden",
          fitColumns ? "w-full md:w-max md:max-w-full" : undefined,
          grouped ? "flex-initial pb-2" : "flex-1 pb-6",
          flush && "rounded-none border-0 bg-transparent shadow-none [&_button:focus-visible]:ring-inset",
        )}>
          {filter && (
            <div className={cn(
              "shrink-0",
              flush ? "pb-3"
                : layoutTier == null ? "p-4 pb-3 md:p-6 md:pb-4"
                : spacious ? "p-6 pb-4"
                : "p-4 pb-3",
            )}>
              {filter}
            </div>
          )}
          <Viewport className={cn(
            "min-h-0",
            grouped ? "flex-auto overflow-auto" : "flex-1",
          )}>
            <div className="min-w-0">
              {mobileList ?? (
                <table
                  aria-label={label}
                  className={cn(
                    "border-separate border-spacing-0 text-left",
                    fitColumns ? "w-full md:w-max md:max-w-full" : "w-full",
                    fixedLayout && "min-w-0",
                    layoutTier == null && "table-fixed text-xs md:text-sm",
                    layoutTier === "compact" && "text-xs",
                    layoutTier === "compact" && (fitColumns ? "table-auto" : "table-fixed"),
                    (layoutTier === "columns" || layoutTier === "full") && "text-sm [&_time]:whitespace-nowrap",
                    (layoutTier === "columns" || layoutTier === "full") && (fixedLayout && !fitColumns ? "table-fixed" : "table-auto"),
                    layoutTier == null && [
                      "[&>tbody>tr>*]:px-4 [&>tbody>tr>*]:py-3 md:[&>tbody>tr>*]:min-h-14 md:[&>tbody>tr>*]:py-4",
                      "[&>tbody>tr>*:first-child]:pl-4 md:[&>tbody>tr>*:first-child]:pl-6",
                      "[&>tbody>tr>*:last-child]:pr-4 md:[&>tbody>tr>*:last-child]:pr-6",
                    ],
                    layoutTier === "compact" && [
                      "[&>tbody>tr>*]:px-2.5 [&>tbody>tr>*]:py-3",
                      "[&>tbody>tr>*:first-child]:pl-4 [&>tbody>tr>*:last-child]:pr-4",
                      "[&>tbody:has(th[rowspan])>tr+tr>td:first-child]:pl-2.5",
                    ],
                    layoutTier != null && layoutTier !== "compact" && !spacious && [
                      "[&>tbody>tr>*]:min-h-14 [&>tbody>tr>*]:px-3 [&>tbody>tr>*]:py-4",
                      "[&>tbody>tr>*:first-child]:pl-4 [&>tbody>tr>*:last-child]:pr-4",
                      "[&>tbody:has(th[rowspan])>tr+tr>td:first-child]:pl-3",
                    ],
                    layoutTier != null && layoutTier !== "compact" && spacious && [
                      "[&>tbody>tr>*]:min-h-14 [&>tbody>tr>*]:px-4 [&>tbody>tr>*]:py-4",
                      "[&>tbody>tr>*:first-child]:pl-6 [&>tbody>tr>*:last-child]:pr-6",
                      "[&>tbody:has(th[rowspan])>tr+tr>td:first-child]:pl-4",
                    ],
                    "[&>tbody>tr>td]:transition-colors [&>tbody>tr:hover>td]:bg-muted/30",
                    grouped && [
                      "[&>tbody>tr+tr>td]:border-t [&>tbody>tr+tr>td]:border-[color:color-mix(in_srgb,var(--border)_55%,var(--card))]",
                      "[&>tbody+tbody>tr:first-child>*]:border-t [&>tbody+tbody>tr:first-child>*]:border-border",
                    ],
                  )}
                >
                  <thead className={cn(
                    "sticky top-0 z-10 bg-card text-xs text-muted-foreground [&_th]:border-b [&_th]:border-border [&_th]:font-medium",
                    layoutTier == null && [
                      "[&_th]:px-4 [&_th]:py-3 md:[&_th]:py-3.5",
                      "[&_th:first-child]:pl-4 md:[&_th:first-child]:pl-6",
                      "[&_th:last-child]:pr-4 md:[&_th:last-child]:pr-6",
                    ],
                    layoutTier === "compact" && [
                      "[&_th]:px-2.5 [&_th]:py-2.5",
                      "[&_th:first-child]:pl-4 [&_th:last-child]:pr-4",
                    ],
                    layoutTier != null && layoutTier !== "compact" && !spacious && [
                      "[&_th]:px-3 [&_th]:py-3",
                      "[&_th:first-child]:pl-4 [&_th:last-child]:pr-4",
                    ],
                    layoutTier != null && layoutTier !== "compact" && spacious && [
                      "[&_th]:px-4 [&_th]:py-3",
                      "[&_th:first-child]:pl-6 [&_th:last-child]:pr-6",
                    ],
                  )}>
                    <tr>{headings}</tr>
                  </thead>
                  {grouped ? children : (
                    <tbody className="[&>tr:not(:last-child)>td]:border-b [&>tr:not(:last-child)>td]:border-border">
                      {children}
                    </tbody>
                  )}
                </table>
              )}
              {emptyMessage && (
                <p className={cn(
                  "py-8 text-sm text-muted-foreground",
                  !flush && (
                    layoutTier == null ? "px-4 md:px-6"
                      : spacious ? "px-6"
                      : "px-4"
                  ),
                )}>
                  {emptyMessage}
                </p>
              )}
            </div>
          </Viewport>
        </Card>
      </SlideIn>
    </div>
  )
}
