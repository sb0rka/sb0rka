import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react"
import { useTranslation } from "react-i18next"
import {
  Button,
  cn,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@sb0rka/ui"

export type MemberSortColumn = "member" | "role" | "added" | "updated"
export type AccessSortColumn = "project" | MemberSortColumn
export type SortDirection = "ascending" | "descending"

interface SortColumn {
  column: AccessSortColumn
  label: string
  direction?: SortDirection
}

interface SortHeaderProps {
  item: SortColumn
  primary: boolean
  descriptionId?: string
  className: string
  onSort: (column: AccessSortColumn) => void
}

function SortDirectionLabel({ direction }: { direction: SortDirection }) {
  const { t } = useTranslation()
  return <span className="sr-only">, {t(`organizations.access.sortDirection.${direction}`)}</span>
}

export function AccessSortHeader({ item, primary, descriptionId, className, onSort }: SortHeaderProps) {
  const { column, label, direction } = item
  const Icon = direction === "ascending" ? ArrowUp : direction === "descending" ? ArrowDown : ArrowUpDown

  return (
    <div
      role="columnheader"
      aria-sort={primary ? direction : undefined}
      data-added-column={column === "added" || undefined}
      data-updated-column={column === "updated" || undefined}
      className={cn(className, "px-0", (column === "added" || column === "updated") && "hidden")}
    >
      <button
        type="button"
        title={label}
        aria-describedby={descriptionId}
        className={cn(
          "group/sort flex h-full w-full min-w-0 items-center gap-1 px-3 text-left transition-colors hover:text-foreground focus-visible:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring",
          direction && "text-foreground",
        )}
        onClick={() => onSort(column)}
      >
        <span className="truncate">{label}</span>
        {!primary && direction && <SortDirectionLabel direction={direction} />}
        <Icon className={cn("size-3.5 shrink-0", !direction && "opacity-30 group-hover/sort:opacity-100 group-focus-visible/sort:opacity-100")} aria-hidden />
      </button>
    </div>
  )
}

export function AccessSortMenu({
  columns,
  descriptionId,
  onSort,
  onReset,
}: {
  columns: readonly SortColumn[]
  descriptionId?: string
  onSort: (column: AccessSortColumn) => void
  onReset: () => void
}) {
  const { t } = useTranslation()

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="shrink-0 text-muted-foreground hover:text-foreground"
          aria-label={t("organizations.access.sort")}
          aria-describedby={descriptionId}
        >
          <ArrowUpDown className="size-4" aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {columns.map(({ column, label, direction }) => (
          <DropdownMenuItem key={column} className="justify-between gap-3" onSelect={() => onSort(column)}>
            <span>{label}</span>
            {direction && <SortDirectionLabel direction={direction} />}
            {direction === "ascending" && <ArrowUp className="size-4" aria-hidden />}
            {direction === "descending" && <ArrowDown className="size-4" aria-hidden />}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem disabled={!columns.some(({ direction }) => direction)} onSelect={onReset}>
          {t("organizations.access.resetSort")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
