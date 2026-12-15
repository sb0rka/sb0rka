import { useRef } from "react"
import { Ellipsis } from "lucide-react"
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@sb0rka/ui"

export interface MemberMenuAction {
  label: string
  disabled?: boolean
  destructive?: boolean
  select: (trigger: HTMLButtonElement) => void
}

export function MemberRowActionMenu({
  label,
  actions,
}: {
  label: string
  actions: MemberMenuAction[]
}) {
  const trigger = useRef<HTMLButtonElement>(null)
  const selection = useRef<MemberMenuAction | null>(null)
  const regularActions = actions.filter((action) => !action.destructive)
  const destructiveActions = actions.filter((action) => action.destructive)

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          ref={trigger}
          type="button"
          variant="ghost"
          size="icon"
          className="size-8 text-muted-foreground hover:text-foreground active:!transform-none"
          aria-label={label}
          disabled={actions.every((action) => action.disabled)}
        >
          <Ellipsis className="size-4" aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="!animate-none [&_[role]:active]:!transform-none"
        onCloseAutoFocus={(event) => {
          const action = selection.current
          selection.current = null
          if (!action || !trigger.current) return
          // Hand focus to the dialog after the menu releases it.
          event.preventDefault()
          action.select(trigger.current)
        }}
      >
        {regularActions.map((action) => (
          <DropdownMenuItem
            key={action.label}
            disabled={action.disabled}
            onSelect={() => { selection.current = action }}
          >
            {action.label}
          </DropdownMenuItem>
        ))}
        {regularActions.length > 0 && destructiveActions.length > 0 && (
          <DropdownMenuSeparator style={{ backgroundColor: "var(--border)" }} />
        )}
        {destructiveActions.map((action) => (
          <DropdownMenuItem
            key={action.label}
            className="text-destructive focus:text-destructive"
            disabled={action.disabled}
            onSelect={() => { selection.current = action }}
          >
            {action.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
