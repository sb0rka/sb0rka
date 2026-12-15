import { cn } from "@sb0rka/ui"

const domainTailLimit = 12
const fallbackTail = 8

// A short @domain stays readable; a long one would consume the whole column.
function splitMiddle(text: string) {
  const at = text.lastIndexOf("@")
  if (at >= 3) {
    const domain = text.slice(at)
    if (domain.length <= domainTailLimit) return { head: text.slice(0, at), tail: domain }
  }
  if (text.length <= fallbackTail) return { head: text, tail: "" }
  return {
    head: text.slice(0, -fallbackTail),
    tail: text.slice(-fallbackTail),
  }
}

export function MiddleEllipsis({ text, className }: { text: string; className?: string }) {
  const { head, tail } = splitMiddle(text)
  return (
    <span title={text} className={cn("inline-flex min-w-0 items-baseline overflow-hidden", className)}>
      <span className="min-w-0 truncate">{head}</span>
      {tail && <span className="shrink-0 whitespace-nowrap">{tail}</span>}
    </span>
  )
}
