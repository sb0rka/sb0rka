import { useState } from "react"
import { useNavigate, useSearchParams } from "react-router-dom"
import { useTranslation } from "react-i18next"
import { Building } from "lucide-react"
import { Badge, Button, buttonPressClass, cn } from "@sb0rka/ui"
import { databasesEnabled } from "@/features/system/info"
import { useProjects, useDatabases } from "./hooks"
import type { ProjectResponse } from "./api"
import { CreateProjectDialog } from "./create-project-dialog"
import { ResourceList } from "@/components/resource-list"
import { ResourceCard } from "@/components/resource-card"
import { OptionMenu, OrganizationStatus } from "../organizations/components"
import { useOrganizations } from "../organizations/hooks"
import { isOrganizationProject } from "./project-ownership"

function ProjectCard({
  project,
  organizationName,
}: {
  project: ProjectResponse
  organizationName?: string
}) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { data, isLoading, isError } = useDatabases(project.public_id)
  const databases = data?.dbis ?? []

  return (
    <ResourceCard
      id={project.public_id}
      name={project.name}
      href={`/projects/${project.public_id}`}
      openLabel={t("projects.cardConnect")}
      copyLabel={t("projects.detail.copyProjectId")}
      mark={organizationName ? (
        <Building className="size-4" aria-hidden />
      ) : undefined}
      badge={
        <Badge
          variant={project.is_active ? "active" : "inactive"}
          className="shrink-0 px-2.5 py-0.5 text-xs font-semibold leading-4"
        >
          {project.is_active ? t("projects.cardOnline") : t("projects.cardOffline")}
        </Badge>
      }
    >
      {organizationName && (
        <p className="truncate text-sm text-muted-foreground" title={organizationName}>
          {organizationName}
        </p>
      )}
      {databasesEnabled ? (
        <div className="hidden text-sm leading-5 text-muted-foreground md:block">
          {isLoading ? (
            <p className="leading-5">{t("common.loading")}</p>
          ) : isError ? (
            <p className="leading-5">{t("common.notAvailable")}</p>
          ) : databases.length === 0 ? (
            <p className="leading-5">{t("databases.empty")}</p>
          ) : (
            <ul className="max-h-32 space-y-0 overflow-y-auto">
              {databases.map((db) => (
                <li key={db.public_id}>
                  <button
                    type="button"
                    className={cn(
                      "w-full truncate rounded-md py-0 text-left font-normal leading-5 text-muted-foreground hover:bg-muted/60 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      buttonPressClass,
                    )}
                    onClick={() =>
                      navigate(`/projects/${project.public_id}/databases/${db.public_id}`)
                    }
                  >
                    {db.name}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </ResourceCard>
  )
}

export function ProjectsPage() {
  const { t } = useTranslation()
  const [createOpen, setCreateOpen] = useState(false)
  const [searchParams, setSearchParams] = useSearchParams()
  const owner = searchParams.get("organization") ?? ""
  const projectList = useProjects()
  const projects = projectList.data?.projects ?? []
  const organizations = useOrganizations()
  const organizationNames = new Map(
    organizations.data?.organizations.map((org) => [org.id, org.name]),
  )
  const visibleProjects = projects.filter((project) => {
    if (!owner) return true
    if (owner === "personal") return !isOrganizationProject(project)
    return project.owner_subject_id === owner
  })
  const ownerOptions = [
    { value: "", label: t("projects.allProjects") },
    { value: "personal", label: t("projects.createDialog.personal") },
    ...Array.from(organizationNames, ([value, label]) => ({ value, label })),
  ]
  const unnamedOwners = new Set(
    projects
      .filter((project) => isOrganizationProject(project) && !organizationNames.has(project.owner_subject_id))
      .map((project) => project.owner_subject_id),
  )
  for (const value of unnamedOwners) {
    ownerOptions.push({
      value,
      label: t("projects.filter.unnamedOrganization", { id: value.slice(0, 8) }),
    })
  }
  const clearFilter = () => changeOwner("")

  function changeOwner(value: string) {
    setSearchParams((previous) => {
      const next = new URLSearchParams(previous)
      if (value) next.set("organization", value)
      else next.delete("organization")
      return next
    })
  }

  return (
    <>
      {projectList.isError ? (
        <OrganizationStatus error action={
          <Button variant="outline" disabled={projectList.isFetching} onClick={() => void projectList.refetch()}>
            {t("organizations.retry")}
          </Button>
        }>
          {t("projects.loadError")}
        </OrganizationStatus>
      ) : projectList.isLoading ? (
        <div className="flex min-h-[500px] flex-1 items-center justify-center">
          <p className="text-sm text-muted-foreground">{t("common.loading")}</p>
        </div>
      ) : (
        <ResourceList
          title={t("projects.title")}
          createLabel={t("projects.create")}
          onCreate={() => setCreateOpen(true)}
          emptyTitle={t(owner ? "projects.noProjects" : "projects.emptyTitle")}
          emptyDescription={t(owner ? "projects.filter.empty" : "projects.emptyDescription")}
          emptyAction={owner ? { label: t("projects.filter.clear"), onClick: clearFilter } : undefined}
          filter={
            <div className="flex flex-wrap items-center gap-3">
              <OptionMenu
                label={t("projects.filter.label")}
                value={owner}
                options={ownerOptions}
                placeholder={t("organizations.fallbackName")}
                onChange={changeOwner}
              />
              {organizations.isError && (
                <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground" role="status">
                  {t("projects.filter.loadError")}
                  <Button size="sm" variant="outline" onClick={() => void organizations.refetch()}>
                    {t("organizations.retry")}
                  </Button>
                </div>
              )}
            </div>
          }
        >
          {visibleProjects.map((project) => (
            <ProjectCard
              key={project.public_id}
              project={project}
              organizationName={organizationNames.get(project.owner_subject_id) ?? (
                isOrganizationProject(project) ? t("organizations.fallbackName") : undefined
              )}
            />
          ))}
        </ResourceList>
      )}

      <CreateProjectDialog open={createOpen} onOpenChange={setCreateOpen} />
    </>
  )
}
