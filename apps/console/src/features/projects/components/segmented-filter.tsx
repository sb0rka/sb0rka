import { useId } from "react"
import { cn } from "@sb0rka/ui"

export function SegmentedFilter<T extends string>({
  label,
  options,
  value,
  onChange,
  className,
}: {
  label: string
  options: { value: T; label: string; count: number | string }[]
  value: T
  onChange: (value: T) => void
  className?: string
}) {
  const name = useId()

  return (
    <fieldset className={cn(
      "flex min-w-0 max-w-full flex-wrap items-center gap-1 rounded-2xl border border-border p-0.5 max-md:rounded-lg",
      className,
    )}>
      <legend className="sr-only">{label}</legend>
      {options.map((option) => (
        <label key={option.value} className="relative flex min-w-0 cursor-pointer">
          <input
            type="radio"
            name={name}
            value={option.value}
            className="peer sr-only"
            checked={value === option.value}
            onChange={() => onChange(option.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault()
                onChange(option.value)
              }
            }}
          />
          <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium text-muted-foreground hover:text-foreground peer-checked:bg-secondary peer-checked:text-foreground peer-focus-visible:ring-1 peer-focus-visible:ring-ring">
            {option.label}
            <span className="tabular-nums text-muted-foreground">{option.count}</span>
          </span>
        </label>
      ))}
    </fieldset>
  )
}
