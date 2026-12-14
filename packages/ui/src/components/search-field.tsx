import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react"
import { Search as SearchIcon, X } from "lucide-react"
import { Button } from "./ui/button"
import { Input } from "./ui/input"
import { cn } from "../lib/utils"

export type SearchLabels = {
  placeholder: string
  label: string
  clearLabel: string
}

type SearchContextValue = {
  query: string
  setQuery: (value: string) => void
  labels: SearchLabels
  active: boolean
  register: (labels: SearchLabels) => () => void
}

const emptyLabels: SearchLabels = { placeholder: "", label: "", clearLabel: "" }

const SearchContext = createContext<SearchContextValue | null>(null)

export function SearchProvider({ children }: { children: ReactNode }) {
  const [query, setQuery] = useState("")
  const [labels, setLabels] = useState<SearchLabels>(emptyLabels)
  const [active, setActive] = useState(false)
  const register = useCallback((next: SearchLabels) => {
    setActive(true)
    setLabels(next)
    setQuery("")
    return () => {
      setActive(false)
      setLabels(emptyLabels)
      setQuery("")
    }
  }, [])
  const value = useMemo(
    () => ({ query, setQuery, labels, active, register }),
    [query, labels, active, register],
  )
  return <SearchContext.Provider value={value}>{children}</SearchContext.Provider>
}

export function useSearchQuery(): string {
  return useContext(SearchContext)?.query ?? ""
}

export function useSearchRegistration(labels: SearchLabels | null) {
  const register = useContext(SearchContext)?.register
  const placeholder = labels?.placeholder ?? ""
  const label = labels?.label ?? ""
  const clearLabel = labels?.clearLabel ?? ""
  const enabled = labels !== null
  useLayoutEffect(() => {
    if (!enabled || !register) return
    return register({ placeholder, label, clearLabel })
  }, [enabled, register, placeholder, label, clearLabel])
}

export function useSearchByName<T>(
  items: readonly T[],
  fields: (item: T) => readonly (string | null | undefined)[],
): T[] {
  const query = useSearchQuery()
  const fieldsRef = useRef(fields)
  fieldsRef.current = fields
  return useMemo(() => {
    const needle = query.trim().toLowerCase()
    if (!needle) return items as T[]
    return items.filter((item) =>
      fieldsRef.current(item).some((field) => field?.toLowerCase().includes(needle) ?? false),
    )
  }, [items, query])
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

export function highlightSearchMatch(value: string, query: string): ReactNode {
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
        className={isMatch ? "font-semibold text-[#2b9a66] underline decoration-[#2b9a66]/60" : undefined}
      >
        {part}
      </span>
    )
  })
}

function useSearchFieldState() {
  const context = useContext(SearchContext)
  const inputRef = useRef<HTMLInputElement>(null)
  return { context, inputRef }
}

export function SearchField({
  variant = "icon",
  className,
  inputClassName,
}: {
  variant?: "icon" | "inline"
  className?: string
  inputClassName?: string
}) {
  const { context, inputRef } = useSearchFieldState()
  if (!context?.active) return null
  if (variant === "inline") {
    return (
      <SearchFieldInline
        className={className}
        inputClassName={inputClassName}
        context={context}
        inputRef={inputRef}
      />
    )
  }
  return <SearchFieldIcon className={className} context={context} inputRef={inputRef} />
}

function SearchFieldInline({
  className,
  inputClassName,
  context,
  inputRef,
}: {
  className?: string
  inputClassName?: string
  context: SearchContextValue
  inputRef: RefObject<HTMLInputElement>
}) {
  const { query, setQuery, labels } = context
  return (
    <div className={cn("relative w-full", className)}>
      <SearchIcon
        className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden
      />
      <Input
        ref={inputRef}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder={labels.placeholder}
        aria-label={labels.label}
        autoComplete="off"
        spellCheck={false}
        className={cn("h-9 w-full pl-9 pr-9 shadow-none", inputClassName)}
      />
      {query ? (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="absolute right-1 top-1/2 h-7 w-7 -translate-y-1/2 text-muted-foreground"
          aria-label={labels.clearLabel}
          onClick={() => {
            setQuery("")
            inputRef.current?.focus()
          }}
        >
          <X className="size-4" aria-hidden />
        </Button>
      ) : null}
    </div>
  )
}

function SearchFieldIcon({
  className,
  context,
  inputRef,
}: {
  className?: string
  context: SearchContextValue
  inputRef: RefObject<HTMLInputElement>
}) {
  const { query, setQuery, labels } = context
  const [open, setOpen] = useState(false)
  const hasQuery = query.trim().length > 0

  function reveal() {
    setOpen(true)
    requestAnimationFrame(() => inputRef.current?.focus())
  }

  return (
    <div
      className={cn(
        "relative flex h-9 w-9 items-center overflow-hidden transition-all duration-200 ease-linear",
        open && "w-60",
        className,
      )}
      onBlur={(event) => {
        if (event.currentTarget.contains(event.relatedTarget as Node | null)) return
        if (!hasQuery) setOpen(false)
      }}
    >
      <Input
        ref={inputRef}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        onFocus={() => setOpen(true)}
        onKeyDown={(event) => {
          if (event.key !== "Escape") return
          setQuery("")
          setOpen(false)
          inputRef.current?.blur()
        }}
        placeholder={labels.placeholder}
        aria-label={labels.label}
        autoComplete="off"
        spellCheck={false}
        tabIndex={open ? 0 : -1}
        className={cn(
          "h-9 w-full pr-9 opacity-0 shadow-none transition-opacity duration-200 ease-linear focus-visible:border-ring focus-visible:ring-0",
          open && "opacity-100",
          hasQuery && "pr-16",
        )}
      />
      {open && hasQuery ? (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="absolute right-9 top-1/2 h-7 w-7 -translate-y-1/2 text-muted-foreground hover:bg-transparent"
          aria-label={labels.clearLabel}
          onClick={() => {
            setQuery("")
            inputRef.current?.focus()
          }}
        >
          <X className="size-4" aria-hidden />
        </Button>
      ) : null}
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className={cn(
          "absolute right-0 top-0 text-foreground",
          open && "hover:bg-transparent focus-visible:ring-0",
        )}
        aria-label={labels.label}
        aria-expanded={open}
        onClick={() => {
          if (open && !hasQuery) {
            setOpen(false)
            return
          }
          reveal()
        }}
      >
        <SearchIcon className="h-4 w-4" />
      </Button>
    </div>
  )
}
