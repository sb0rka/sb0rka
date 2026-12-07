import { useMatch, useParams, useSearchParams } from "react-router-dom"
import { useTranslation } from "react-i18next"
import { SectionSidebar, type SidebarCollapseProps } from "./section-sidebar"
import { databasesEnabled } from "@/features/system/info"
import {
  isProjectTabLocked,
  projectTabIcon,
  PROJECT_TABS,
  resolveProjectTab,
  type ProjectTab,
} from "@/features/projects/project-tabs"

const iconHoverClass: Record<ProjectTab, string> = {
  overview: "motion-safe:group-hover:-translate-y-px",
  models: "motion-safe:group-hover:-translate-y-px",
  databases: "group-hover:scale-[1.06] motion-safe:group-hover:-translate-y-0.5",
  "data-explorer": "group-hover:scale-[1.06] motion-safe:group-hover:-translate-y-0.5",
  secrets: "group-hover:scale-100 motion-safe:group-hover:-rotate-[18deg]",
  members: "motion-safe:group-hover:-translate-y-px",
  settings: "group-hover:scale-100 motion-safe:group-hover:rotate-[72deg]",
}

export function ProjectSidebar({
  collapsed = false,
  onToggleCollapsed,
}: SidebarCollapseProps) {
  const { t } = useTranslation()
  const { id = "" } = useParams<{ id: string }>()
  const [searchParams] = useSearchParams()
  const databaseRouteMatch =
    useMatch({ path: "/projects/:id/databases/:resourceId", end: false }) !== null
  const metricRouteMatch = useMatch("/projects/:id/metrics/:metric") !== null
  const isDatabaseDetailsRoute = databasesEnabled && databaseRouteMatch
  const isMetricDetailsRoute = databasesEnabled && metricRouteMatch
  const tabParam = searchParams.get("tab")
  const activeTab: ProjectTab = isDatabaseDetailsRoute
    ? "databases"
    : isMetricDetailsRoute
      ? "overview"
      : resolveProjectTab(tabParam)

  const items = PROJECT_TABS.map((tab) => {
    const soon = isProjectTabLocked(tab)
    return {
      href: `/projects/${id}?tab=${tab}`,
      labelKey: tab === "data-explorer" ? "tabs.dataExplorer" : "tabs." + tab,
      icon: projectTabIcon[tab],
      iconClassName: soon ? undefined : iconHoverClass[tab],
      isActive: !soon && activeTab === tab,
      dividerBefore: tab === "settings",
      soonBadge: soon ? t("nav.soonBadge") : undefined,
    }
  })

  return (
    <SectionSidebar
      items={items}
      collapsed={collapsed}
      onToggleCollapsed={onToggleCollapsed}
    />
  )
}
