import { useTranslation } from "react-i18next"
import { ChevronRight } from "lucide-react"
import { formatDateOnly } from "@/lib/format-date"
import type { SecretRow } from "./project-detail-tab-types"

interface MobileSecretsListProps {
  rows: SecretRow[]
  emptyMessage: string
  searchQuery?: string
  onRowClick: (row: SecretRow) => void
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

function renderHighlightedText(value: string, query: string): React.ReactNode {
  const normalizedQuery = query.trim()
  if (!normalizedQuery) return value

  const regex = new RegExp(`(${escapeRegExp(normalizedQuery)})`, "gi")
  const parts = value.split(regex)

  return parts.map((part, index) => {
    if (!part) return null
    const isMatch = part.toLowerCase() === normalizedQuery.toLowerCase()

    return (
      <span
        key={`${part}-${index}`}
        className={
          isMatch
            ? "font-semibold text-[#2b9a66] underline decoration-[#2b9a66]/60"
            : ""
        }
      >
        {part}
      </span>
    )
  })
}

export function MobileSecretsList({
  rows,
  emptyMessage,
  searchQuery = "",
  onRowClick,
}: MobileSecretsListProps) {
  const { t } = useTranslation()

  if (rows.length === 0) {
    return <p className="py-8 text-sm text-muted-foreground">{emptyMessage}</p>
  }

  return (
    <ul className="w-full divide-y divide-border border-t border-border pb-3">
      {rows.map((row) => (
        <li key={row.id}>
          <button
            type="button"
            onClick={() => onRowClick(row)}
            className="flex min-h-16 w-full items-center justify-between gap-3 px-1 py-2.5 text-left hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
          >
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className="text-sm font-medium text-foreground [overflow-wrap:anywhere]">
                {renderHighlightedText(row.name, searchQuery)}
              </span>
              <span className="flex flex-wrap items-baseline gap-x-2 text-xs text-muted-foreground">
                <span>{t("secrets.version")} {row.currentVersionNo || "—"}</span>
                <span aria-hidden>·</span>
                <span>{t("common.labels.updatedAt")} {formatDateOnly(row.updatedAt)}</span>
              </span>
            </span>
            <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          </button>
        </li>
      ))}
    </ul>
  )
}
