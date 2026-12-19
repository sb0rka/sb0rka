import { useLayoutEffect, useRef, useState } from "react"
import { Link } from "react-router-dom"
import { useTranslation } from "react-i18next"
import { Button } from "@sb0rka/ui"
import { PageStagger, SlideIn } from "@/components/motion/page-entrance"
import { useProjects } from "@/features/projects/hooks"
import { useMdUp } from "@/lib/use-md-up"
import { isNotFound } from "./api"
import { ASSEMBLY_MIN_VISIBLE_MS, AssemblingLoader, useMinimumVisible } from "./components/assembling.tsx"
import { AccountSummary } from "./components/plan-hero-card"
import { TopUpReturn } from "./components/top-up-dialog"
import { ProjectPlanUsageCard } from "./components/project-plan-usage-card"
import { ProjectQuotasCard } from "./components/project-quotas-card"
import {
  useAccountBalance,
  useAccountPlan,
  useInitializeAccount,
  useProjectsQuotaOverview,
} from "./hooks"
import { localizedName } from "./quota-format"

import { CorporateBillingContact } from "./components/billing-actions"
import { useAuth } from "@/features/auth/auth-provider"
import { useQuickStartProgress } from "@/features/quick-start/progress"

function PageTitle() {
  const { t } = useTranslation()
  return <h1 className="text-2xl font-semibold text-foreground">{t("subscription.title")}</h1>
}

function scrollTo(id: string, block: ScrollLogicalPosition) {
  const behavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth"
  document.getElementById(id)?.scrollIntoView({ behavior, block })
}

export function SubscriptionPage() {
  return (
    <>
      <TopUpReturn />
      <SubscriptionContent />
    </>
  )
}

function SubscriptionContent() {
  const { t, i18n } = useTranslation()
  const { user } = useAuth()
  const quickStart = useQuickStartProgress(user?.id ?? "")
  const planQuery = useAccountPlan()
  const balanceQuery = useAccountBalance()
  const projectsQuery = useProjects()
  const projects = projectsQuery.data?.projects ?? []
  const overview = useProjectsQuotaOverview(projects)
  const initialize = useInitializeAccount()
  const isMdUp = useMdUp()
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [isMobileUsageOpen, setIsMobileUsageOpen] = useState(false)
  const pendingScrollId = useRef<string | null>(null)
  const showPlanAssembling = useMinimumVisible(planQuery.isPending, ASSEMBLY_MIN_VISIBLE_MS)
  const showProjectsAssembling = useMinimumVisible(projectsQuery.isPending, ASSEMBLY_MIN_VISIBLE_MS)

  const ordered = [...overview].sort((left, right) => {
    if (left.nearLimit !== right.nearLimit) return left.nearLimit ? -1 : 1
    return left.project.name.localeCompare(right.project.name, i18n.language)
  })
  const selected =
    ordered.find((view) => view.project.public_id === selectedId) ?? ordered[0] ?? null
  const expandedProjectId = isMobileUsageOpen ? selectedId : null
  const activeProjectId = isMdUp ? selected?.project.public_id : expandedProjectId

  useLayoutEffect(() => {
    const projectId = pendingScrollId.current
    pendingScrollId.current = null
    if (!isMdUp && projectId !== null && projectId === expandedProjectId) {
      // Closing the previous card can shift the selected project before we scroll.
      scrollTo(`subscription-project-${projectId}`, "start")
    }
  }, [isMdUp, expandedProjectId])

  function selectProject(projectId: string) {
    if (isMdUp) {
      scrollTo("project-plan-usage", "nearest")
    } else if (projectId === expandedProjectId) {
      setIsMobileUsageOpen(false)
      return
    } else {
      pendingScrollId.current = projectId
      setIsMobileUsageOpen(true)
    }
    setSelectedId(projectId)
  }

  if (showPlanAssembling) {
    return (
      <div className="flex min-h-0 w-full flex-1 flex-col gap-4">
        <PageTitle />
        <AssemblingLoader className="min-h-0 flex-1 py-0" />
      </div>
    )
  }

  if (isNotFound(planQuery.error)) {
    return (
      <div className="flex w-full flex-col gap-4">
        <PageTitle />
        <div className="flex flex-1 flex-col items-center justify-center gap-3 rounded-lg border border-border px-6 py-16 text-center">
          <h2 className="text-2xl font-semibold tracking-tight">{t("subscription.notInitializedTitle")}</h2>
          <p className="max-w-md text-sm text-muted-foreground">
            {t("subscription.notInitializedDescription")}
          </p>
          <Button
            type="button"
            className="mt-2"
            disabled={initialize.isPending}
            onClick={() => initialize.mutate()}
          >
            {initialize.isPending ? t("subscription.initializing") : t("subscription.initialize")}
          </Button>
          {initialize.isError ? (
            <p className="text-sm text-destructive">{t("subscription.initializeError")}</p>
          ) : null}
        </div>
      </div>
    )
  }

  if (planQuery.isError || !planQuery.data) {
    return (
      <div className="flex w-full flex-col gap-4">
        <PageTitle />
        <div className="flex flex-col items-start gap-3 rounded-lg border border-border p-6">
          <p className="text-sm text-destructive">{t("subscription.loadError")}</p>
          <Button type="button" variant="outline" onClick={() => void planQuery.refetch()}>
            {t("subscription.retry")}
          </Button>
        </div>
      </div>
    )
  }

  return (
    <PageStagger className="flex min-h-0 w-full flex-1 flex-col gap-10">
      <SlideIn className="flex flex-col gap-4">
        <PageTitle />
        {quickStart?.stage === "ready" && (
          <Link to="/quick-start" className="self-start text-sm font-medium underline underline-offset-4">{t("quickStart.returnToRequest")}</Link>
        )}
        <AccountSummary
          planName={localizedName(planQuery.data, i18n.language)}
          balance={balanceQuery.data}
          balanceLoading={balanceQuery.isPending}
          balanceError={balanceQuery.isError}
          onBalanceRetry={() => void balanceQuery.refetch()}
        />
        <div className="flex items-baseline justify-between gap-4 pr-2">
          <CorporateBillingContact />
          <Link
            to="/subscription/receipts"
            className="shrink-0 text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
          >
            {t("subscription.receiptsTitle")}
          </Link>
        </div>
      </SlideIn>
      <SlideIn className="flex min-h-0 flex-1 flex-col">
        <section className="flex min-h-0 flex-1 flex-col gap-3">
          <h2 className="text-sm font-semibold">{t("subscription.projectsTitle")}</h2>
          {showProjectsAssembling ? (
            <AssemblingLoader className="min-h-0 flex-1 py-0" />
          ) : projectsQuery.isError ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border p-4">
              <p className="text-sm text-destructive">{t("subscription.projectsError")}</p>
              <Button type="button" variant="outline" onClick={() => void projectsQuery.refetch()}>
                {t("subscription.retry")}
              </Button>
            </div>
          ) : ordered.length === 0 ? (
            <div className="flex flex-col items-start gap-3 rounded-lg border border-border p-6">
              <p className="text-sm text-muted-foreground">{t("subscription.projectsEmpty")}</p>
              <Button asChild>
                <Link to="/projects">{t("subscription.projectsEmptyAction")}</Link>
              </Button>
            </div>
          ) : (
            <div className="flex w-full min-w-0 flex-col items-stretch gap-8 md:flex-row md:flex-wrap md:items-start">
              <ul
                role={isMdUp ? "listbox" : "list"}
                aria-label={t("subscription.projectsTitle")}
                className="grid w-full min-w-0 grid-cols-1 gap-3 md:w-[min(100%,32rem)] md:shrink-0"
              >
                {ordered.map((view) => {
                  const projectId = view.project.public_id
                  const isSelected = activeProjectId === projectId
                  return (
                    <li
                      key={projectId}
                      role={isMdUp ? "presentation" : undefined}
                      className="min-w-0"
                    >
                      <ProjectQuotasCard
                        view={view}
                        selected={isSelected}
                        isInline={!isMdUp}
                        inlineUsage={
                          !isMdUp && isSelected ? <ProjectPlanUsageCard view={view} isInline /> : null
                        }
                        onSelect={() => selectProject(projectId)}
                      />
                    </li>
                  )
                })}
              </ul>
              {isMdUp && selected ? <ProjectPlanUsageCard view={selected} /> : null}
            </div>
          )}
        </section>
      </SlideIn>
    </PageStagger>
  )
}
