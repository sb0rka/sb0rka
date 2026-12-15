import { useRef, type ReactNode } from "react"
import { Ellipsis } from "lucide-react"
import { Button, cn, highlightSearchMatch } from "@sb0rka/ui"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import type { MemberMenuAction } from "./member-row-action-menu"

export function MobileMemberRow({
  name,
  email,
  searchQuery = "",
  selfLabel,
  role,
  actionLabel,
  actions,
}: {
  name: string
  email?: string
  searchQuery?: string
  selfLabel?: string
  role: ReactNode
  actionLabel: string
  actions: MemberMenuAction[]
}) {
  const trigger = useRef<HTMLButtonElement>(null)
  const selection = useRef<MemberMenuAction | null>(null)

  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto_2.75rem] items-center gap-x-2 py-2">
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-1.5 text-sm">
        <span className="min-w-0 font-medium [overflow-wrap:anywhere]">
          {highlightSearchMatch(name, searchQuery)}
        </span>
        {selfLabel && <span className="text-xs text-muted-foreground">{selfLabel}</span>}
      </div>
      <div className="col-start-2 row-start-1 shrink-0 justify-self-end">{role}</div>
      <div className="col-start-3 row-start-1 flex h-9 items-center">
        {actions.length > 0 && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                ref={trigger}
                type="button"
                variant="ghost"
                className="size-11 p-0 text-muted-foreground"
                aria-label={actionLabel}
                disabled={actions.every((action) => action.disabled)}
              >
                <Ellipsis className="size-5" aria-hidden />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="end"
              className="max-h-[var(--radix-dropdown-menu-content-available-height)] max-w-[var(--radix-dropdown-menu-content-available-width)] overflow-y-auto !animate-none"
              onCloseAutoFocus={(event) => {
                const action = selection.current
                selection.current = null
                if (!action || !trigger.current) return
                // Hand focus to the dialog after the menu releases it.
                event.preventDefault()
                action.select(trigger.current)
              }}
            >
              {actions.map((action) => (
                <DropdownMenuItem
                  key={action.label}
                  className={cn("min-h-11", action.destructive && "text-destructive")}
                  disabled={action.disabled}
                  onSelect={() => { selection.current = action }}
                >
                  {action.label}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
      {email && email !== name && (
        <p className="col-span-full pb-1 text-xs text-muted-foreground [overflow-wrap:anywhere]">
          {highlightSearchMatch(email, searchQuery)}
        </p>
      )}
    </li>
  )
}
