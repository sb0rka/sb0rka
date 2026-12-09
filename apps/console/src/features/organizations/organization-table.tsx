import type { ReactNode } from "react"
import { Card, cn, ScrollArea } from "@sb0rka/ui"
import { SlideIn } from "@/components/motion/page-entrance"

interface OrganizationTableProps {
  label: string
  filter?: ReactNode
  headings: ReactNode
  children: ReactNode
  emptyMessage?: string
  grouped?: boolean
}

export function OrganizationTable({
  label,
  filter,
  headings,
  children,
  emptyMessage,
  grouped = false,
}: OrganizationTableProps) {
  const Viewport = grouped ? "div" : ScrollArea

  return (
    <SlideIn className={cn("flex min-h-0 flex-col", grouped ? "flex-initial" : "flex-1")}>
      <Card className={cn("flex min-h-0 flex-col overflow-hidden", grouped ? "flex-initial pb-2" : "flex-1 pb-6")}>
        {filter && <div className="shrink-0 p-4 pb-3 md:p-6 md:pb-4">{filter}</div>}
        <Viewport className={cn("min-h-0 md:mx-6", grouped ? "flex-auto overflow-auto" : "flex-1")}>
          <div className="w-full min-w-0">
            <table
              aria-label={label}
              className={cn(
                "w-full table-fixed border-separate border-spacing-0 text-left text-xs md:text-sm",
                "[&>tbody>tr>*]:px-4 [&>tbody>tr>*]:py-3 md:[&>tbody>tr>*]:h-14 md:[&>tbody>tr>*]:py-4",
                grouped && [
                  "[&>tbody>tr+tr>td]:border-t [&>tbody>tr+tr>td]:border-[color:color-mix(in_srgb,var(--border)_55%,var(--card))]",
                  "[&>tbody+tbody>tr:first-child>*]:border-t [&>tbody+tbody>tr:first-child>*]:border-border",
                ],
              )}
            >
              <thead className="sticky top-0 z-10 bg-card text-muted-foreground [&_th]:h-10 [&_th]:border-b [&_th]:border-border [&_th]:px-4 [&_th]:font-medium md:[&_th]:h-12">
                <tr>{headings}</tr>
              </thead>
              {grouped ? children : (
                <tbody className="[&>tr:not(:last-child)>td]:border-b [&>tr:not(:last-child)>td]:border-border">
                  {children}
                </tbody>
              )}
            </table>
            {emptyMessage && (
              <p className="px-4 py-8 text-sm text-muted-foreground">{emptyMessage}</p>
            )}
          </div>
        </Viewport>
      </Card>
    </SlideIn>
  )
}
