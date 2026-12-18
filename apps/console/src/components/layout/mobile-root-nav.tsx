import { type ComponentType, useLayoutEffect, useRef, useState } from "react"
import { Link, useLocation, useMatch, useSearchParams } from "react-router-dom"
import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import {
  Blocks, Building, ChevronLeft, ChevronRight, DoorClosedLocked,
  Layers, LogOut, Mail, Menu, Moon, Sun, UserRound, Wallet,
} from "lucide-react"
import { useTranslation } from "react-i18next"
import {
  Badge,
  Button,
  buttonPressClass,
  cn,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  MobileNavItem as MobileNavTab,
  SborkaLogoMark,
  SborkaLogoWordmarkText,
  useTheme,
} from "@sb0rka/ui"
import { ContactDialogContent } from "@/components/layout/contact-form-button"
import { useLanguageSwitch } from "@/components/use-language-switch"
import { useAuth } from "@/features/auth/auth-provider"
import { useLogout } from "@/features/auth/hooks"
import { useDatabase, useProject, useSecrets } from "@/features/projects/hooks"
import {
  isProjectTabLocked,
  PROJECT_TABS,
  projectTabIcon,
  resolveProjectTab,
  type ProjectTab,
} from "@/features/projects/project-tabs"
import { parseSecretFilter, secretsListHref } from "@/features/projects/secret-filters"
import type { SectionNavItem } from "./section-sidebar"
import { organizationsRoute } from "@/features/organizations/routes"
import { databasesEnabled, isCommunityEdition, usePlatformInfo } from "@/features/system/info"

const profileMenuItemClass = cn(
  "grid min-h-11 grid-cols-[1.75rem_minmax(0,1fr)] items-center gap-2 font-medium [&>:first-child]:justify-self-center",
  "transition-none active:transform-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring",
)
// Override the inline HSL declaration in the published UI package until its next release.
const profileSeparatorStyle = { backgroundColor: "var(--border)", opacity: 0.6 }
const switchEase = [0.4, 0, 0.2, 1] as const
const compactTabClass = "px-0.5 max-[359px]:text-[10px]"
const scrollHintClass = "pointer-events-none absolute top-1/2 size-4 -translate-y-1/2 text-muted-foreground opacity-70"

const projectTabLabelKeyById: Record<ProjectTab, string> = {
  overview: "tabs.overview",
  models: "tabs.models",
  databases: "tabs.databases",
  "data-explorer": "tabs.dataExplorer",
  secrets: "tabs.secrets",
  members: "tabs.members",
  settings: "tabs.settings",
}

type MobileNavItem = {
  labelKey?: string
  label?: string
  icon?: ComponentType<{ className?: string }>
  href: string
  isActive: boolean
  locked?: boolean
  lockedBadge?: string
  soonBadge?: string
  upgradeLabel?: string
  upgradeHref?: string
}

const rootMobileNavItems = [
  { labelKey: "nav.projects", icon: Layers, href: "/projects" },
  { labelKey: "nav.organizations", icon: Building, href: organizationsRoute },
  { labelKey: "nav.subscription", icon: Wallet, href: "/subscription" },
  { labelKey: "nav.integrations", icon: Blocks, href: "/integrations" },
] as const

function isDisabled(item: MobileNavItem) {
  return Boolean(item.locked || item.soonBadge)
}

function useMobileProjectContext() {
  const [searchParams] = useSearchParams()
  const databaseQueryMatch = useMatch("/projects/:id/databases/:resourceId/query")
  const databaseDetailsMatch = useMatch({
    path: "/projects/:id/databases/:resourceId",
    end: true,
  })
  const databaseRouteMatch = useMatch({ path: "/projects/:id/databases/:resourceId", end: false })
  const metricDetailsMatch = useMatch("/projects/:id/metrics/:metric")
  const projectMatch = useMatch({ path: "/projects/:id", end: true })
  const projectNestedMatch = useMatch("/projects/:id/*")

  const isProjectView = projectMatch !== null || projectNestedMatch !== null
  const projectId = isProjectView
    ? (databaseQueryMatch?.params.id ??
      databaseDetailsMatch?.params.id ??
      metricDetailsMatch?.params.id ??
      projectNestedMatch?.params.id ??
      projectMatch?.params.id ??
      "")
    : ""

  const tabParam = searchParams.get("tab")
  const activeTab: ProjectTab = databasesEnabled && databaseRouteMatch
    ? "databases"
    : databasesEnabled && metricDetailsMatch
      ? "overview"
      : resolveProjectTab(tabParam)

  return {
    projectId,
    isProjectView,
    activeTab,
    databaseQueryMatch: databasesEnabled ? databaseQueryMatch : null,
    databaseDetailsMatch: databasesEnabled ? databaseDetailsMatch : null,
    metricDetailsMatch: databasesEnabled ? metricDetailsMatch : null,
    projectMatch,
  }
}

function useMobileProjectHeader() {
  const { t } = useTranslation()
  const [searchParams] = useSearchParams()
  const {
    projectId,
    isProjectView,
    activeTab,
    databaseQueryMatch,
    databaseDetailsMatch,
    metricDetailsMatch,
    projectMatch,
  } = useMobileProjectContext()
  const resourceId =
    databaseQueryMatch?.params.resourceId?.trim() ??
    databaseDetailsMatch?.params.resourceId?.trim()

  const { data: project } = useProject(projectId)
  const { data: database } = useDatabase(projectId, resourceId)
  const { data: secretsData } = useSecrets(projectId)

  if (!isProjectView) {
    return null
  }

  if (databaseQueryMatch) {
    return {
      backHref: `/projects/${projectId}/databases/${resourceId}`,
      backLabel: t("databaseQuery.backToDatabase"),
      title: database?.name ?? t("projects.fallbackResource"),
    }
  }

  if (databaseDetailsMatch) {
    return {
      backHref: `/projects/${projectId}?tab=databases`,
      backLabel: t("databases.backToList"),
      title: database?.name ?? resourceId ?? t("projects.fallbackResource"),
    }
  }

  if (metricDetailsMatch) {
    return {
      backHref: `/projects/${projectId}?tab=overview`,
      backLabel: t("metrics.backToOverview"),
      title: project?.name ?? t("projects.fallbackProject"),
    }
  }

  if (projectMatch) {
    const selectedSecretId = searchParams.get("secret")?.trim()

    if (activeTab === "secrets" && selectedSecretId) {
      const selectedSecret = secretsData?.secrets.find(
        (secret) => secret.public_id === selectedSecretId,
      )
      return {
        backHref: secretsListHref(projectId, parseSecretFilter(searchParams.get("type"))),
        backLabel: t("tabs.secrets"),
        title: selectedSecret?.name ?? selectedSecretId,
      }
    }

    if (activeTab === "models") {
      const keyId = searchParams.get("key")?.trim()
      if (keyId) {
        const selectedKey = secretsData?.secrets.find((secret) => secret.public_id === keyId)
        return {
          backHref: `/projects/${projectId}?tab=models`,
          backLabel: t("tabs.models"),
          title: selectedKey?.name ?? keyId,
        }
      }
    }

    if (activeTab !== "overview") {
      const backTabByActiveTab: Partial<Record<ProjectTab, ProjectTab>> = {
        databases: "overview",
        secrets: "overview",
        settings: "overview",
        "data-explorer": "databases",
      }
      const backTab = backTabByActiveTab[activeTab] ?? "overview"

      return {
        backHref: `/projects/${projectId}?tab=${backTab}`,
        backLabel:
          backTab === "overview"
            ? t("metrics.backToOverview")
            : backTab === "databases"
              ? t("databases.backToList")
              : t(projectTabLabelKeyById[backTab]),
        title: t(projectTabLabelKeyById[activeTab]),
      }
    }
  }

  return {
    backHref: "/projects",
    backLabel: t("projects.allProjects"),
    title: project?.name ?? t("projects.fallbackProject"),
  }
}

function useMobileNavItems(): MobileNavItem[] {
  const { t } = useTranslation()
  const location = useLocation()
  const platformInfo = usePlatformInfo()
  const subscriptionLocked = isCommunityEdition(platformInfo.data)
  const { projectId, isProjectView, activeTab } = useMobileProjectContext()

  if (!isProjectView || !projectId) {
    return rootMobileNavItems.map((item) => ({
      ...item,
      locked: item.href === "/subscription" && subscriptionLocked,
      isActive:
        item.href === "/projects" || item.href === organizationsRoute || item.href === "/subscription"
          ? location.pathname === item.href ||
            location.pathname.startsWith(`${item.href}/`)
          : location.pathname === item.href,
    }))
  }

  return PROJECT_TABS.map((tab) => ({
    labelKey: tab === "databases" ? "tabs.databasesShort" : projectTabLabelKeyById[tab],
    icon: tab === "members" ? DoorClosedLocked : projectTabIcon[tab],
    href: tab === "data-explorer"
      ? `/projects/${projectId}/mobile-data-explorer`
      : `/projects/${projectId}?tab=${tab}`,
    isActive: activeTab === tab,
    soonBadge: isProjectTabLocked(tab) ? t("nav.soonBadge") : undefined,
  }))
}

function MobileAlphaWarning() {
  const { t } = useTranslation()

  return (
    <Dialog>
      <DialogTrigger
        className="flex h-11 min-w-11 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        aria-label={t("app.alphaWarning")}
      >
        <span className="rounded-full bg-[var(--alpha-badge-bg)] px-2 py-0.5 text-[10px] font-semibold leading-4 text-[var(--alpha-badge-fg)]">
          alpha
        </span>
      </DialogTrigger>
      <DialogContent hideCloseButton className="max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-sm overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-lg">{t("app.alphaWarning")}</DialogTitle>
          <DialogDescription>{t("app.alphaToastDescription")}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose asChild>
            <Button className="h-11 w-full">{t("app.alphaToastAction")}</Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function MobileRootNav({ organization }: { organization?: { name: string; items: SectionNavItem[] } }) {
  const { t } = useTranslation()
  const { user } = useAuth()
  const logoutMutation = useLogout()
  const { resolvedAppearance, setTheme } = useTheme()
  const darkMode = resolvedAppearance === "dark"
  const themeLabel = t(darkMode ? "header.darkMode" : "header.lightMode")
  const { currentLanguage, switchLanguage, switchLabel } = useLanguageSwitch()
  const reduceMotion = useReducedMotion()
  const languageExitY = currentLanguage === "en" ? -14 : 14
  const profileMenuTrigger = useRef<HTMLButtonElement>(null)
  const openContactsAfterMenu = useRef(false)
  const [contactsOpen, setContactsOpen] = useState(false)
  const projectHeader = useMobileProjectHeader()
  const defaultItems = useMobileNavItems()
  const items = organization?.items ?? defaultItems
  const mobileNavItems: MobileNavItem[] = [...items].sort(
    (a, b) => Number(isDisabled(a)) - Number(isDisabled(b)),
  )
  const title = organization?.name ?? projectHeader?.title
  const SectionIcon = organization ? Building : Layers
  const navRef = useRef<HTMLDivElement>(null)
  const activeHref = mobileNavItems.find((item) => item.isActive)?.href
  const [canScrollLeft, setCanScrollLeft] = useState(false)
  const [canScrollRight, setCanScrollRight] = useState(false)
  const [compactSql, setCompactSql] = useState(false)

  useLayoutEffect(() => {
    const nav = navRef.current
    if (!nav) return

    const updateScrollHints = () => {
      const maxScroll = nav.scrollWidth - nav.clientWidth
      // Allow for fractional tab widths and Safari's elastic overscroll.
      setCanScrollLeft(maxScroll > 1 && nav.scrollLeft > 1)
      setCanScrollRight(maxScroll > 1 && maxScroll - nav.scrollLeft > 1)
    }

    const observer = new ResizeObserver(() => {
      // All tabs have equal width. The Russian SQL label needs more room.
      const tabWidth = nav.firstElementChild?.clientWidth ?? 0
      setCompactSql(tabWidth < (currentLanguage === "ru" ? 90 : 76))
      nav.querySelector('[aria-current="page"]')?.scrollIntoView({ block: "nearest", inline: "nearest" })
      updateScrollHints()
    })
    observer.observe(nav)
    nav.addEventListener("scroll", updateScrollHints)
    return () => {
      observer.disconnect()
      nav.removeEventListener("scroll", updateScrollHints)
    }
  }, [activeHref, currentLanguage, mobileNavItems.length])

  return (
    <>
      <header
        data-toast-anchor
        className="fixed inset-x-0 top-0 z-40 bg-[var(--mobile-chrome-bg)] pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] pt-[env(safe-area-inset-top,0px)] shadow-[inset_0_-1px_0_var(--border)]"
      >
        <div className="flex h-[var(--mobile-header-height)] items-center justify-between gap-3">
          {title ? (
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <Link
                to={organization ? organizationsRoute : "/projects"}
                aria-label={t(organization ? "nav.organizations" : "nav.projects")}
                className={cn(
                  "flex size-11 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted/60 hover:text-foreground",
                  buttonPressClass,
                )}
              >
                <SectionIcon className="size-5" />
              </Link>
              <p className="min-w-0 truncate text-sm font-semibold text-foreground">
                {title}
              </p>
            </div>
          ) : (
            <Link to="/projects" className="flex h-11 min-w-0 items-center gap-2">
              <SborkaLogoMark />
              <SborkaLogoWordmarkText />
            </Link>
          )}

          <div className="flex shrink-0 items-center gap-1.5">
            <MobileAlphaWarning />
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  ref={profileMenuTrigger}
                  variant="ghost"
                  size="icon"
                  className="size-11 shrink-0 rounded-full hover:bg-transparent motion-reduce:transition-none motion-reduce:active:transform-none"
                  aria-label={t("header.openProfileMenu")}
                >
                  <Menu className="size-5" aria-hidden />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="end"
                sideOffset={12}
                collisionPadding={12}
                className={cn(
                  "mobile-profile-menu w-64 min-w-0 overflow-y-auto overscroll-contain rounded-xl bg-popover text-popover-foreground shadow-xl",
                  "dark:bg-[var(--mobile-chrome-bg)] dark:shadow-[-3px_4px_10px_rgb(0_0_0/0.9),-10px_16px_36px_rgb(0_0_0/0.75)]",
                )}
                onCloseAutoFocus={(event) => {
                  if (!openContactsAfterMenu.current) return
                  openContactsAfterMenu.current = false
                  // Let the dialog take focus after the menu releases it.
                  event.preventDefault()
                  setContactsOpen(true)
                }}
              >
                <div className="min-w-0 space-y-0.5 px-2.5 py-2 text-base font-semibold">
                  <p className="truncate">{user?.username ?? t("header.account")}</p>
                  {user?.email ? (
                    <p className="truncate text-xs font-normal text-muted-foreground">
                      {user.email}
                    </p>
                  ) : null}
                </div>
                <DropdownMenuSeparator style={profileSeparatorStyle} />
                <DropdownMenuItem asChild className={profileMenuItemClass}>
                  <Link to="/profile">
                    <UserRound className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                    {t("header.profileSettings")}
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem
                  aria-haspopup="dialog"
                  className={profileMenuItemClass}
                  onSelect={() => { openContactsAfterMenu.current = true }}
                >
                  <Mail className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                  {t("header.contactsTitle")}
                </DropdownMenuItem>
                <DropdownMenuSeparator style={profileSeparatorStyle} />
                <DropdownMenuItem
                  className={profileMenuItemClass}
                  aria-label={`${themeLabel}. ${t("header.toggleTheme")}`}
                  onSelect={(event) => {
                    event.preventDefault()
                    setTheme(darkMode ? "light" : "dark")
                  }}
                >
                  <span className="relative size-4 shrink-0 text-muted-foreground" aria-hidden>
                    <AnimatePresence mode="wait" initial={false}>
                      <motion.span
                        key={resolvedAppearance}
                        className="absolute inset-0"
                        initial={reduceMotion
                          ? { opacity: 0 }
                          : { rotate: 180, scale: 0.4, opacity: 0 }
                        }
                        animate={{ rotate: 0, scale: 1, opacity: 1 }}
                        exit={reduceMotion
                          ? { opacity: 0 }
                          : { rotate: -180, scale: 0.4, opacity: 0 }
                        }
                        transition={reduceMotion ? { duration: 0.15 } : { duration: 0.45, ease: switchEase }}
                      >
                        {darkMode ? <Moon className="size-4" /> : <Sun className="size-4" />}
                      </motion.span>
                    </AnimatePresence>
                  </span>
                  {themeLabel}
                </DropdownMenuItem>
                <DropdownMenuItem
                  className={profileMenuItemClass}
                  aria-label={`${t("language.label")}. ${switchLabel}`}
                  textValue={t("language.label")}
                  onSelect={(event) => {
                    event.preventDefault()
                    switchLanguage()
                  }}
                >
                  <span
                    aria-hidden
                    className="relative size-4 overflow-hidden text-[10px] font-semibold leading-none text-muted-foreground"
                  >
                    <AnimatePresence mode="wait" initial={false}>
                      <motion.span
                        key={currentLanguage}
                        className="absolute inset-0 flex items-center justify-center"
                        initial={reduceMotion
                          ? { opacity: 0 }
                          : { y: -languageExitY, opacity: 0, scale: 0.82, filter: "blur(3px)" }
                        }
                        animate={{ y: 0, opacity: 1, scale: 1, filter: "blur(0px)" }}
                        exit={reduceMotion
                          ? { opacity: 0 }
                          : { y: languageExitY, opacity: 0, scale: 0.82, filter: "blur(3px)" }
                        }
                        transition={reduceMotion ? { duration: 0.15 } : { duration: 0.32, ease: switchEase }}
                      >
                        {currentLanguage.toUpperCase()}
                      </motion.span>
                    </AnimatePresence>
                  </span>
                  {t("language.label")}
                </DropdownMenuItem>
                <DropdownMenuSeparator style={profileSeparatorStyle} />
                <DropdownMenuItem
                  className={cn(profileMenuItemClass, "text-red-700 dark:text-red-300")}
                  onSelect={() => logoutMutation.mutate()}
                  disabled={logoutMutation.isPending}
                >
                  <LogOut className="size-4 shrink-0" aria-hidden />
                  {t("header.logout")}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </header>

      <Dialog open={contactsOpen} onOpenChange={setContactsOpen}>
        <ContactDialogContent
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            profileMenuTrigger.current?.focus()
          }}
        />
      </Dialog>

      <nav className="fixed inset-x-3 bottom-[max(env(safe-area-inset-bottom),0.75rem)] z-40 rounded-2xl border border-border bg-[var(--mobile-chrome-bg)] shadow-lg">
        <div
          ref={navRef}
          className="grid auto-cols-[minmax(min(6rem,calc((100%_-_0.75rem)/4)),1fr)] grid-flow-col gap-1 overflow-x-auto overscroll-x-contain scroll-px-1.5 rounded-[inherit] p-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {mobileNavItems.map((item) => {
            const label = item.label ?? t(item.labelKey!)
            const displayLabel = compactSql && item.labelKey === "tabs.dataExplorer"
              ? t("dataExplorer.tabSql")
              : label
            if (item.soonBadge) {
              const Icon = item.icon
              return (
                <div key={item.href} className="relative">
                  <div
                    className={cn(
                      "flex min-h-12 w-full cursor-default flex-col items-center justify-center gap-1 rounded-xl text-[11px] font-medium text-muted-foreground opacity-50",
                      compactTabClass,
                    )}
                    aria-disabled="true"
                  >
                    {Icon ? <Icon className="size-4" /> : null}
                    <span aria-hidden className="max-w-full truncate">{displayLabel}</span>
                    <span className="sr-only">{label}, {item.soonBadge}</span>
                  </div>
                  <Badge
                    variant="inactive"
                    aria-hidden
                    className="pointer-events-none absolute right-0 -top-1.5 px-1 py-0 text-[10px] leading-3"
                  >
                    {item.soonBadge}
                  </Badge>
                </div>
              )
            }
            return (
              <MobileNavTab
                key={item.href}
                asChild
                icon={item.icon}
                label={displayLabel}
                active={item.isActive}
                locked={item.locked}
                lockedBadge={
                  item.locked ? (item.lockedBadge ?? t("nav.lockedBadge")) : undefined
                }
                upgradeLabel={item.upgradeLabel}
                upgradeHref={item.upgradeHref}
                className={compactTabClass}
              >
                <Link to={item.href} aria-label={label} aria-current={item.isActive ? "page" : undefined} />
              </MobileNavTab>
            )
          })}
        </div>
        {canScrollLeft && (
          <ChevronLeft aria-hidden className={cn(scrollHintClass, "left-1 bg-gradient-to-r from-[var(--mobile-chrome-bg)]")} />
        )}
        {canScrollRight && (
          <ChevronRight aria-hidden className={cn(scrollHintClass, "right-1 bg-gradient-to-l from-[var(--mobile-chrome-bg)]")} />
        )}
      </nav>
    </>
  )
}
