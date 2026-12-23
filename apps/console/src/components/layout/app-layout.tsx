import { useState, useSyncExternalStore } from "react"
import { Outlet, useMatch, useSearchParams } from "react-router-dom"
import { useTranslation } from "react-i18next"
import { Layers, Wallet } from "lucide-react"
import { useOrganizationNavigation } from "@/features/organizations/navigation"
import { SectionSidebar } from "./section-sidebar"
import { Sidebar } from "./sidebar"
import { ProjectSidebar } from "./project-sidebar"
import { Header, type BreadcrumbItem } from "./header"
import { MobileRootNav } from "./mobile-root-nav"
import { LayoutProvider, useLayoutContext } from "./layout-context"
import { useDatabase, useProject, useSecrets } from "@/features/projects/hooks"
import { parseSecretFilter, secretsListHref } from "@/features/projects/secret-filters"
import { projectTabIcon, resolveProjectTab, type ProjectTab } from "@/features/projects/project-tabs"
import { databasesEnabled } from "@/features/system/info"
import { ScrollArea, SearchProvider, ToastPinned, AlphaToast } from "@sb0rka/ui"

const DATA_EXPLORER_NARROW_MAX_WIDTH = 1439
const ALPHA_UNDERSTOOD_KEY = "alpha-understood"

function useDataExplorerNarrowViewport() {
  return useSyncExternalStore(
    (onStoreChange) => {
      const mediaQueryList = window.matchMedia(
        `(max-width: ${DATA_EXPLORER_NARROW_MAX_WIDTH}px)`,
      )
      mediaQueryList.addEventListener("change", onStoreChange)
      return () => mediaQueryList.removeEventListener("change", onStoreChange)
    },
    () =>
      window.matchMedia(`(max-width: ${DATA_EXPLORER_NARROW_MAX_WIDTH}px)`).matches,
    () => false,
  )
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

function readAlphaNoticeOpen() {
  try {
    return !localStorage.getItem(ALPHA_UNDERSTOOD_KEY)
  } catch {
    return true
  }
}

function AlphaNotice({ open, onDismiss }: { open: boolean; onDismiss: () => void }) {
  const { t } = useTranslation()

  if (!open) return null

  return (
    <ToastPinned>
      <AlphaToast
        className="w-full"
        title={t("app.alphaToastTitle")}
        description={t("app.alphaToastDescription")}
        actionLabel={t("app.alphaToastAction")}
        detailsLabel={t("app.alphaToastInfo")}
        detailsTitle={t("app.alphaToastDetailsTitle")}
        details={t("app.alphaToastDetails")}
        // docsHref={t("nav.docsHref")}
        // docsLabel={t("app.alphaToastDocs")}
        onAction={onDismiss}
      />
    </ToastPinned>
  )
}

export function AppLayout() {
  return (
    <LayoutProvider>
      <AppLayoutContent />
    </LayoutProvider>
  )
}

function AppLayoutContent() {
  const { t } = useTranslation()
  const { dataExplorerAiPanelOpen } = useLayoutContext()
  const isDataExplorerNarrowViewport = useDataExplorerNarrowViewport()
  const [searchParams] = useSearchParams()
  const orgNavigation = useOrganizationNavigation()
  const organization = orgNavigation?.sidebar
  const isProjectRoot = useMatch("/projects/:id") !== null
  const isProjectNested = useMatch("/projects/:id/*") !== null
  const projectRootMatch = useMatch("/projects/:id")
  const projectNestedMatch = useMatch("/projects/:id/*")
  const databaseDetailsMatch = useMatch("/projects/:id/databases/:resourceId")
  const isProjectOpen = isProjectRoot || isProjectNested
  const isPlansPage = useMatch("/subscription/plans") !== null
  const isReceiptsPage = useMatch("/subscription/receipts") !== null
  const projectId =
    databaseDetailsMatch?.params.id ??
    projectNestedMatch?.params.id ??
    projectRootMatch?.params.id ??
    ""
  const resourceId = databaseDetailsMatch?.params.resourceId?.trim()
  const tabParam = searchParams.get("tab")
  const activeTab: ProjectTab = databasesEnabled && databaseDetailsMatch
    ? "databases"
    : resolveProjectTab(tabParam)
  const { data: project } = useProject(projectId)
  const { data: database } = useDatabase(projectId, resourceId)
  const { data: secretsData } = useSecrets(projectId)
  const selectedSecretId = searchParams.get("secret")?.trim()
  const selectedSecret =
    selectedSecretId && activeTab === "secrets"
      ? secretsData?.secrets.find((secret) => secret.public_id === selectedSecretId)
      : undefined
  const modelsKeyId = searchParams.get("key")?.trim()
  const selectedModelKey =
    activeTab === "models" && modelsKeyId
      ? secretsData?.secrets.find((secret) => secret.public_id === modelsKeyId)
      : undefined
  const secretFilter = parseSecretFilter(searchParams.get("type"))
  const activeProjectTabHref =
    activeTab === "secrets"
      ? secretsListHref(projectId, secretFilter)
      : `/projects/${projectId}?tab=${activeTab}`
  const projectOverviewHref = `/projects/${projectId}?tab=overview`
  const tabLabelById: Record<ProjectTab, string> = {
    overview: t(projectTabLabelKeyById.overview),
    models: t(projectTabLabelKeyById.models),
    databases: t(projectTabLabelKeyById.databases),
    "data-explorer": t(projectTabLabelKeyById["data-explorer"]),
    secrets: t(projectTabLabelKeyById.secrets),
    members: t(projectTabLabelKeyById.members),
    settings: t(projectTabLabelKeyById.settings),
  }
  const breadcrumbs: BreadcrumbItem[] = isProjectOpen
    ? [
        { label: t("nav.projects"), href: "/projects", icon: Layers },
        {
          label: project?.name ?? t("projects.fallbackProject"),
          href: projectOverviewHref,
        },
        ...(activeTab === "data-explorer"
          ? [
              {
                label: tabLabelById.databases,
                href: `/projects/${projectId}?tab=databases`,
                icon: projectTabIcon.databases,
              },
              {
                label: tabLabelById["data-explorer"],
                icon: projectTabIcon["data-explorer"],
              },
            ]
          : databasesEnabled && databaseDetailsMatch
            ? [
                {
                  label: tabLabelById.databases,
                  href: `/projects/${projectId}?tab=databases`,
                  icon: projectTabIcon.databases,
                },
                {
                  label: database?.name ?? resourceId ?? t("projects.fallbackResource"),
                },
              ]
            : activeTab === "secrets" && selectedSecretId
              ? [
                  {
                    label: tabLabelById.secrets,
                    href: secretsListHref(projectId, secretFilter),
                    icon: projectTabIcon.secrets,
                  },
                  {
                    label: selectedSecret?.name ?? selectedSecretId,
                  },
                ]
              : activeTab === "models" && modelsKeyId
                ? [
                    {
                      label: tabLabelById.models,
                      href: `/projects/${projectId}?tab=models`,
                      icon: projectTabIcon.models,
                    },
                    {
                      label: selectedModelKey?.name ?? modelsKeyId,
                    },
                  ]
              : [
                  {
                    label: tabLabelById[activeTab],
                    href: activeProjectTabHref,
                    icon: projectTabIcon[activeTab],
                  },
                ]),
      ]
    : isReceiptsPage
      ? [
          { label: t("nav.subscription"), href: "/subscription", icon: Wallet },
          { label: t("subscription.receiptsTitle") },
        ]
      : isPlansPage
      ? [
          { label: t("nav.subscription"), href: "/subscription", icon: Wallet },
          {
            label: t(
              searchParams.get("kind") === "project"
                ? "subscription.projectPlansTitle"
                : "subscription.accountPlansTitle",
            ),
          },
        ]
      : orgNavigation?.breadcrumbs ?? []

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [sectionSidebarCollapsed, setSectionSidebarCollapsed] = useState(false)
  const [alphaNoticeOpen, setAlphaNoticeOpen] = useState(readAlphaNoticeOpen)
  const autoCollapseProjectSidebar =
    databasesEnabled &&
    activeTab === "data-explorer" &&
    dataExplorerAiPanelOpen &&
    isDataExplorerNarrowViewport

  return (
    <SearchProvider>
      <div className="flex min-h-dvh w-full md:h-screen">
        {!isProjectOpen && !organization && (
          <div className="hidden h-full md:block">
            <Sidebar
              collapsed={sidebarCollapsed}
              onToggleCollapsed={() => setSidebarCollapsed((c) => !c)}
            />
          </div>
        )}
        {organization && (
          <div className="hidden h-full min-h-0 md:block">
            <SectionSidebar
              items={organization.items}
              collapsed={sectionSidebarCollapsed}
              onToggleCollapsed={() => setSectionSidebarCollapsed((c) => !c)}
            />
          </div>
        )}
        {isProjectOpen && (
          <div className="hidden h-full min-h-0 md:block">
            <ProjectSidebar
              collapsed={sectionSidebarCollapsed || autoCollapseProjectSidebar}
              onToggleCollapsed={() => setSectionSidebarCollapsed((c) => !c)}
            />
          </div>
        )}
        <div className="md:hidden">
          <MobileRootNav
            organization={organization}
            onAlphaBadgeClick={() => setAlphaNoticeOpen(true)}
          />
        </div>
        <div className="flex min-w-0 flex-1 flex-col md:min-h-0">
          <div className="hidden md:block">
            <Header
              breadcrumbs={breadcrumbs}
              onAlphaBadgeClick={() => setAlphaNoticeOpen(true)}
            />
          </div>
          <main className="flex min-h-0 flex-1 flex-col bg-background">
            <ScrollArea
              type="always"
              className="min-h-0 min-w-0 flex-1 [&_[data-radix-scroll-area-viewport]]:overflow-x-hidden [&_[data-radix-scroll-area-viewport]>div]:!flex [&_[data-radix-scroll-area-viewport]>div]:min-h-full"
            >
              <div className="flex min-h-full w-full flex-1 flex-col px-4 md:p-6 pb-[calc(5.75rem+env(safe-area-inset-bottom))] pt-[var(--mobile-content-top)]">
                <Outlet />
                <AlphaNotice
                  open={alphaNoticeOpen}
                  onDismiss={() => {
                    try {
                      localStorage.setItem(ALPHA_UNDERSTOOD_KEY, "1")
                    } catch {
                      /* ignore quota / private mode */
                    }
                    setAlphaNoticeOpen(false)
                  }}
                />
              </div>
            </ScrollArea>
          </main>
        </div>
      </div>
    </SearchProvider>
  )
}
