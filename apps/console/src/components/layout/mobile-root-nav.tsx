import { type ComponentType, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react"
import { Link, useLocation, useMatch, useSearchParams } from "react-router-dom"
import {
  BarChart3, Blocks, Building, Check, ChevronRight, Cpu, Database, KeyRound, Languages,
  Layers, LogOut, Mail, Moon, User, UserRound, Users, Wallet,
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
  DropdownMenuGroup,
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
import { supportedLanguages } from "@/lib/i18n"
import { useAuth } from "@/features/auth/auth-provider"
import { useLogout } from "@/features/auth/hooks"
import { useDatabase, useProject, useSecrets } from "@/features/projects/hooks"
import { resolveProjectTab, type ProjectTab } from "@/features/projects/project-tabs"
import { parseSecretFilter, secretsListHref } from "@/features/projects/secret-filters"
import type { SectionNavItem } from "./section-sidebar"
import { organizationsRoute } from "@/features/organizations/routes"
import { databasesEnabled, isCommunityEdition, usePlatformInfo } from "@/features/system/info"

const compactNavQuery = "(max-width: 379px)"
const profileMenuItemClass = "min-h-11 gap-2.5 font-medium focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring motion-reduce:transition-none motion-reduce:active:transform-none"
// Override the inline HSL declaration in the published UI package until its next release.
const profileSeparatorStyle = { backgroundColor: "var(--border)", opacity: 0.6 }

function subscribeToCompactNav(onChange: () => void) {
  const media = window.matchMedia(compactNavQuery)
  media.addEventListener("change", onChange)
  return () => media.removeEventListener("change", onChange)
}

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
  compactLabelKey?: string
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
  { labelKey: "nav.organizations", compactLabelKey: "nav.organizationsShort", icon: Building, href: organizationsRoute },
  { labelKey: "nav.subscription", icon: Wallet, href: "/subscription" },
  { labelKey: "nav.integrations", icon: Blocks, href: "/integrations" },
] as const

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
  const {
    projectId,
    isProjectView,
    activeTab,
    databaseQueryMatch,
    databaseDetailsMatch,
    metricDetailsMatch,
  } = useMobileProjectContext()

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

  const isDatabasesActive =
    activeTab === "databases" ||
    activeTab === "data-explorer" ||
    databaseDetailsMatch !== null ||
    databaseQueryMatch !== null

  return [
    {
      labelKey: "tabs.overview",
      icon: BarChart3,
      href: `/projects/${projectId}?tab=overview`,
      isActive:
        activeTab === "overview" ||
        activeTab === "settings" ||
        metricDetailsMatch !== null,
    },
    {
      labelKey: "tabs.models",
      icon: Cpu,
      href: `/projects/${projectId}?tab=models`,
      isActive: activeTab === "models",
    },
    {
      labelKey: "tabs.databasesShort",
      icon: Database,
      href: `/projects/${projectId}?tab=databases`,
      isActive: databasesEnabled && isDatabasesActive,
      soonBadge: databasesEnabled ? undefined : t("nav.soonBadge"),
    },
    {
      labelKey: "tabs.secrets",
      icon: KeyRound,
      href: `/projects/${projectId}?tab=secrets`,
      isActive: activeTab === "secrets",
    },
    {
      labelKey: "tabs.members",
      icon: Users,
      href: `/projects/${projectId}?tab=members`,
      isActive: activeTab === "members",
    },
  ]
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
  const { currentLanguage, setLanguage } = useLanguageSwitch()
  const [languagesOpen, setLanguagesOpen] = useState(false)
  const languageTrigger = useRef<HTMLDivElement>(null)
  const languageGroup = useRef<HTMLDivElement>(null)
  const selectedLanguage = useRef<HTMLDivElement>(null)
  const profileMenuTrigger = useRef<HTMLButtonElement>(null)
  const openContactsAfterMenu = useRef(false)
  const [contactsOpen, setContactsOpen] = useState(false)
  const projectHeader = useMobileProjectHeader()
  const defaultItems = useMobileNavItems()
  const mobileNavItems: MobileNavItem[] = organization?.items ?? defaultItems
  const title = organization?.name ?? projectHeader?.title
  const SectionIcon = organization ? Building : Layers
  const compactNav = useSyncExternalStore(
    subscribeToCompactNav,
    () => window.matchMedia(compactNavQuery).matches,
    () => false,
  )

  useLayoutEffect(() => {
    if (!languagesOpen) return
    languageGroup.current?.scrollIntoView({ block: "nearest" })
    selectedLanguage.current?.focus()
  }, [languagesOpen])

  function collapseLanguages() {
    setLanguagesOpen(false)
    languageTrigger.current?.focus()
  }

  return (
    <>
      <header
        data-toast-anchor
        className="fixed inset-x-0 top-0 z-40 border-b border-border bg-[var(--mobile-chrome-bg)] pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] pt-[env(safe-area-inset-top,0px)]"
      >
        <div className="flex h-[3.75rem] items-center justify-between gap-3">
          {title ? (
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <Link
                to={organization ? organizationsRoute : "/projects"}
                aria-label={t(organization ? "nav.organizations" : "nav.projects")}
                className={cn(
                  "flex size-9 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted/60 hover:text-foreground",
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
            <Link to="/projects" className="flex min-w-0 items-center gap-2">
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
                  variant="outline"
                  size="icon"
                  className="size-11 shrink-0 rounded-full data-[state=open]:border-slate-400 data-[state=open]:bg-accent dark:data-[state=open]:border-zinc-600 motion-reduce:transition-none motion-reduce:active:transform-none"
                  aria-label={t("header.openProfileMenu")}
                >
                  <User className="size-4" aria-hidden />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="end"
                sideOffset={15}
                collisionPadding={12}
                className={cn(
                  "mobile-profile-menu w-64 min-w-0 overflow-y-auto overscroll-contain rounded-xl bg-popover text-popover-foreground shadow-xl",
                  "dark:bg-[var(--mobile-chrome-bg)] dark:shadow-[-3px_4px_10px_rgb(0_0_0/0.9),-10px_16px_36px_rgb(0_0_0/0.75)]",
                )}
                onEscapeKeyDown={(event) => {
                  if (!languagesOpen) return
                  event.preventDefault()
                  collapseLanguages()
                }}
                onCloseAutoFocus={(event) => {
                  setLanguagesOpen(false)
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
                  role="menuitemcheckbox"
                  aria-checked={darkMode}
                  onSelect={(event) => {
                    event.preventDefault()
                    setTheme(darkMode ? "light" : "dark")
                  }}
                >
                  <Moon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                  {t("header.darkMode")}
                  <span
                    aria-hidden
                    className={cn(
                      "ml-auto flex h-5 w-9 shrink-0 rounded-full p-0.5",
                      darkMode ? "bg-foreground" : "bg-slate-500",
                    )}
                  >
                    <span className={cn(
                      "size-4 rounded-full bg-background shadow-sm motion-safe:transition-transform motion-safe:duration-150",
                      darkMode && "translate-x-4",
                    )} />
                  </span>
                </DropdownMenuItem>
                <DropdownMenuItem
                  ref={languageTrigger}
                  className={profileMenuItemClass}
                  aria-expanded={languagesOpen}
                  textValue={t("language.label")}
                  onSelect={(event) => {
                    event.preventDefault()
                    setLanguagesOpen(!languagesOpen)
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "ArrowRight") {
                      event.preventDefault()
                      setLanguagesOpen(true)
                    }
                  }}
                >
                  <Languages className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                  <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3">
                    <span>{t("language.label")}</span>
                    {!languagesOpen && (
                      <span className="ml-auto text-[13px] font-normal text-muted-foreground" lang={currentLanguage}>
                        {t(`language.${currentLanguage}`)}
                      </span>
                    )}
                  </span>
                  <ChevronRight
                    aria-hidden
                    className={cn("size-4 shrink-0 text-muted-foreground", languagesOpen && "rotate-90")}
                  />
                </DropdownMenuItem>
                {languagesOpen && (
                  <DropdownMenuGroup
                    ref={languageGroup}
                    aria-label={t("language.label")}
                    onKeyDown={(event) => {
                      if (event.key === "ArrowLeft") {
                        event.preventDefault()
                        collapseLanguages()
                      }
                    }}
                  >
                    {supportedLanguages.map((language) => (
                      <DropdownMenuItem
                        key={language}
                        ref={language === currentLanguage ? selectedLanguage : undefined}
                        className={cn(
                          profileMenuItemClass,
                          "justify-between pl-[34px] font-normal focus:bg-transparent focus-visible:bg-muted [@media(hover:hover)]:hover:bg-muted",
                        )}
                        role="menuitemradio"
                        aria-checked={language === currentLanguage}
                        lang={language}
                        onSelect={() => setLanguage(language)}
                      >
                        {t(`language.${language}`)}
                        {language === currentLanguage && <Check className="size-4 shrink-0" aria-hidden />}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuGroup>
                )}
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

      <nav className="fixed inset-x-3 bottom-[max(env(safe-area-inset-bottom),0.75rem)] z-40 rounded-2xl border border-border bg-[var(--mobile-chrome-bg)] p-1.5 shadow-lg">
        <div className={cn(
          "grid gap-1",
          mobileNavItems.length === 5 && "grid-cols-5",
          mobileNavItems.length === 4 && "grid-cols-4",
          mobileNavItems.length === 3 && "grid-cols-3",
        )}>
          {mobileNavItems.map((item) => {
            const label = item.label ?? t(item.labelKey!)
            const displayLabel = compactNav && item.compactLabelKey ? t(item.compactLabelKey) : label
            if (item.soonBadge) {
              const Icon = item.icon
              return (
                <div key={item.href} className="relative min-w-0">
                  <div
                    className={cn(
                      "flex min-h-12 w-full cursor-default flex-col items-center justify-center gap-1 rounded-xl px-2 text-[11px] font-medium text-muted-foreground opacity-50",
                      title ? undefined : "px-0.5 max-[399px]:text-[10px]",
                    )}
                    aria-disabled="true"
                  >
                    {Icon ? <Icon className="size-4" /> : null}
                    <span className="max-w-full truncate">{displayLabel}</span>
                    <span className="sr-only">, {item.soonBadge}</span>
                  </div>
                  <Badge
                    variant="inactive"
                    aria-hidden
                    className="pointer-events-none absolute -right-1 -top-2 px-1.5"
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
                className={!title || mobileNavItems.length === 5 ? "min-w-0 px-0.5 max-[399px]:text-[10px]" : undefined}
              >
                <Link to={item.href} aria-label={label} aria-current={item.isActive ? "page" : undefined} />
              </MobileNavTab>
            )
          })}
        </div>
      </nav>
    </>
  )
}
