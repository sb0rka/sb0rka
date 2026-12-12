import type { ReactNode } from "react"
import { Card, ScrollArea } from "@sb0rka/ui"
import { SlideIn } from "@/components/motion/page-entrance"

interface OrganizationTableProps {
  label: string
  filter?: ReactNode
  headings: ReactNode
  children: ReactNode
  emptyMessage?: string
}

export function OrganizationTable({ label, filter, headings, children, emptyMessage }: OrganizationTableProps) {
  return (
    <div className="flex min-h-0 w-full min-w-0 flex-1 flex-col">
      <SlideIn className="flex min-h-0 w-full flex-1 flex-col">
        <Card className="flex min-h-0 flex-1 flex-col overflow-hidden pb-6">
          {filter && (
            <div className="shrink-0 p-4 pb-3 md:p-6 md:pb-4">{filter}</div>
          )}
          <ScrollArea className="min-h-0 flex-1">
            <div className="min-w-0">
              <table
                aria-label={label}
                className="w-full table-fixed border-separate border-spacing-0 text-left text-xs md:text-sm [&>tbody>tr>*]:px-4 [&>tbody>tr>*]:py-3 md:[&>tbody>tr>*]:min-h-14 md:[&>tbody>tr>*]:py-4 [&>tbody>tr>*:first-child]:pl-4 md:[&>tbody>tr>*:first-child]:pl-6 [&>tbody>tr>*:last-child]:pr-4 md:[&>tbody>tr>*:last-child]:pr-6 [&>tbody>tr>td]:transition-colors [&>tbody>tr:hover>td]:bg-muted/30"
              >
                <thead className="sticky top-0 z-10 bg-card text-xs text-muted-foreground [&_th]:border-b [&_th]:border-border [&_th]:px-4 [&_th]:py-3 [&_th]:font-medium md:[&_th]:py-3.5 [&_th:first-child]:pl-4 md:[&_th:first-child]:pl-6 [&_th:last-child]:pr-4 md:[&_th:last-child]:pr-6">
                  <tr>{headings}</tr>
                </thead>
                <tbody className="[&>tr:not(:last-child)>td]:border-b [&>tr:not(:last-child)>td]:border-border">
                  {children}
                </tbody>
              </table>
              {emptyMessage && (
                <p className="px-4 py-8 text-sm text-muted-foreground md:px-6">{emptyMessage}</p>
              )}
            </div>
          </ScrollArea>
        </Card>
      </SlideIn>
    </div>
  )
}
