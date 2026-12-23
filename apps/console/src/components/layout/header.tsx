import type { ComponentType } from "react"
import { Link } from "react-router-dom"
import { ChevronRight } from "lucide-react"
import { useTranslation } from "react-i18next"
import { useAuth } from "@/features/auth/auth-provider"
import { useLogout } from "@/features/auth/hooks"
import {
  Badge,
  Button,
  buttonPressClass,
  cn,
  ThemeToggle,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  SearchField,
} from "@sb0rka/ui"
import { LanguageSwitcher } from "@/components/language-switcher"
import { ContactFormButton } from "@/components/layout/contact-form-button"

export interface BreadcrumbItem {
  label: string
  href?: string
  icon?: ComponentType<{ className?: string }>
}

interface HeaderProps {
  breadcrumbs: BreadcrumbItem[]
  onAlphaBadgeClick: () => void
}

function accountInitial(email: string | undefined, username: string | undefined): string {
  const fromUser = username?.trim()
  if (fromUser) {
    const first = fromUser[0]
    return first ? first.toUpperCase() : "?"
  }
  const fromEmail = email?.trim()
  if (fromEmail) {
    const first = fromEmail[0]
    return first ? first.toUpperCase() : "?"
  }
  return "?"
}

export function Header({ breadcrumbs, onAlphaBadgeClick }: HeaderProps) {
  const { t } = useTranslation()
  const { user } = useAuth()
  const logoutMutation = useLogout()

  return (
    <header className="flex h-[var(--app-header-height)] shrink-0 items-center justify-between gap-4 border-b border-border bg-[var(--sidebar-bg)] px-6">
      <nav className="flex min-w-0 flex-1 items-center gap-2.5 overflow-hidden">
        {breadcrumbs.map((item, index) => {
          const isLast = index === breadcrumbs.length - 1
          const isLink = !!item.href && !isLast
          const Icon = item.icon
          const content = (
            <>
              {Icon ? (
                <span className="inline-flex shrink-0" aria-hidden>
                  <Icon className="h-4 w-4" />
                </span>
              ) : null}
              <span className="truncate">{item.label}</span>
            </>
          )
          return (
            <div
              key={`${item.label}-${index}`}
              className={cn("flex min-w-0 items-center gap-2.5", isLast ? "flex-1" : "shrink-0")}
            >
              {index > 0 && (
                <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
              )}
              {isLink ? (
                <Link
                  to={item.href as string}
                  title={item.label}
                  className={cn(
                    "flex min-w-0 max-w-full items-center gap-2 text-sm text-muted-foreground hover:text-foreground",
                    buttonPressClass,
                  )}
                >
                  {content}
                </Link>
              ) : (
                <span
                  title={item.label}
                  className={cn(
                    "flex min-w-0 max-w-full items-center gap-2",
                    isLast ? "text-sm text-foreground" : "text-sm text-muted-foreground",
                  )}
                >
                  {content}
                </span>
              )}
            </div>
          )
        })}
      </nav>

      <div className="flex shrink-0 items-center gap-2">
        {/* <Button variant="ghost" size="sm" className="text-sm font-medium">
          Оставить фидбек
        </Button>

        <Button
          variant="outline"
          size="icon"
          className="h-10 w-10 rounded-full"
          aria-label="Помощь"
        >
          <HelpCircle className="h-4 w-4" />
        </Button> */}

        <SearchField />

        <button
          type="button"
          className="shrink-0 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          title={t("app.alphaToastTitle")}
          aria-label={t("app.alphaToastTitle")}
          onClick={onAlphaBadgeClick}
        >
          <Badge className="rounded-full border-0 bg-[var(--alpha-badge-bg)] px-2.5 py-0.5 text-xs font-semibold leading-4 text-[var(--alpha-badge-fg)]">
            alpha
          </Badge>
        </button>

        <ContactFormButton />

        <ThemeToggle />

        <LanguageSwitcher />

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              className="h-auto gap-2 rounded-lg px-2 py-1.5 hover:bg-muted/60"
              aria-label={t("header.openProfileMenu")}
            >
              {user ? (
                <>
                  <div className="flex min-w-0 flex-col items-end justify-center gap-0 text-left leading-normal">
                    <span className="truncate text-xs font-medium text-foreground">
                      {user.username}
                    </span>
                  </div>
                  <div className="flex size-8 shrink-0 items-center justify-center rounded-full border border-border bg-background">
                    <span className="text-xs font-medium text-muted-foreground">
                      {accountInitial(user.email, user.username)}
                    </span>
                  </div>
                </>
              ) : null}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            sideOffset={8}
            className="w-56 rounded-md border border-border bg-popover p-1 shadow-md"
          >
            <div className="rounded-sm px-2 py-1.5 text-sm font-semibold text-popover-foreground">
                <span className="truncate">{user?.email ?? t("header.account")}</span>
            </div>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild className="px-2 py-1.5">
              <Link to="/profile" className="w-full">
                {t("header.profileSettings")}
              </Link>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              className="px-2 py-1.5 text-destructive focus:text-destructive"
              onSelect={() => logoutMutation.mutate()}
              disabled={logoutMutation.isPending}
            >
              {t("header.logout")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  )
}
