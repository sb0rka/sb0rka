import { useState } from "react"
import { Link, useSearchParams } from "react-router-dom"
import { useTranslation } from "react-i18next"
import { Building, UserRound } from "lucide-react"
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

function matchesOwnerFilter(project: ProjectResponse, owner: string) {
  if (!owner) return true
  if (owner === "personal") return !isOrganizationProject(project)
  return isOrganizationProject(project) && project.owner_subject_id === owner
}

function ProjectCard({
  project,
  ownerName,
}: {
  project: ProjectResponse
  ownerName: string
}) {
  const { t } = useTranslation()
  const { data, isLoading, isError } = useDatabases(project.public_id)
  const databases = data?.dbis ?? []
  const OwnerIcon = isOrganizationProject(project) ? Building : UserRound

  return (
    <ResourceCard
      id={project.public_id}
      name={project.name}
      href={`/projects/${project.public_id}`}
      openOnCard
      copyLabel={t("projects.detail.copyProjectId")}
      badge={
        <Badge
          variant={project.is_active ? "active" : "inactive"}
          className="shrink-0 px-2.5 py-0.5 text-xs font-semibold leading-4"
        >
          {project.is_active ? t("projects.cardOnline") : t("projects.cardOffline")}
        </Badge>
      }
    >
      <p className="flex min-w-0 items-center gap-1.5 text-sm text-muted-foreground" title={ownerName}>
        <OwnerIcon className="size-4 shrink-0" aria-hidden />
        <span className="truncate">{ownerName}</span>
      </p>
      {databasesEnabled ? (
        <div className="hidden text-sm leading-5 text-muted-foreground md:block">
          {isLoading ? (
            <p className="leading-5">{t("common.loading")}</p>
          ) : isError ? (
            <p className="leading-5">{t("common.notAvailable")}</p>
          ) : databases.length === 0 ? (
            <p className="leading-5">{t("databases.empty")}</p>
          ) : (
            <ul className="relative z-20 max-h-32 overflow-y-auto">
              {databases.map((db) => (
                <li key={db.public_id}>
                  <Link
                    to={`/projects/${project.public_id}/databases/${db.public_id}`}
                    className={cn(
                      "block truncate rounded-md font-normal leading-5 text-muted-foreground hover:bg-muted/60 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                      buttonPressClass,
                    )}
                  >
                    {db.name}
                  </Link>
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
  const [createdProject, setCreatedProject] = useState<ProjectResponse>()
  const [searchParams, setSearchParams] = useSearchParams()
  const owner = searchParams.get("organization") ?? ""
  const projectList = useProjects()
  const projects = projectList.data?.projects ?? []
  const organizations = useOrganizations()
  const organizationNames = new Map(
    organizations.data?.organizations.map((org) => [org.id, org.name]),
  )
  const visibleProjects = projects.filter((project) => matchesOwnerFilter(project, owner))
  const showCreatedProject = createdProject && !matchesOwnerFilter(createdProject, owner)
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

  function getOwnerName(project: ProjectResponse) {
    if (!isOrganizationProject(project)) return t("projects.createDialog.personal")
    return organizationNames.get(project.owner_subject_id) ?? t(
      "projects.filter.unnamedOrganization", { id: project.owner_subject_id.slice(0, 8) },
    )
  }

  function changeOwner(value: string) {
    setCreatedProject(undefined)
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
          onCreate={() => {
            setCreatedProject(undefined)
            setCreateOpen(true)
          }}
          fluidCards
          emptyTitle={t(owner ? "projects.noProjects" : "projects.emptyTitle")}
          emptyDescription={t(owner ? "projects.filter.empty" : "projects.emptyDescription")}
          emptyAction={owner ? { label: t("projects.filter.clear"), onClick: clearFilter } : undefined}
          filter={
            <>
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
              <div role="status">
                {showCreatedProject && (
                  <p className="mt-3 rounded-md border border-border px-3 py-2 text-sm text-muted-foreground [overflow-wrap:anywhere]">
                    {t("projects.createdUnderOwner", { owner: getOwnerName(createdProject) })}{" "}
                    <Link
                      to={`/projects/${createdProject.public_id}`}
                      className="rounded-sm text-foreground underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {createdProject.name}
                    </Link>
                  </p>
                )}
              </div>
            </>
          }
        >
          {visibleProjects.map((project) => (
            <ProjectCard
              key={project.public_id}
              project={project}
              ownerName={getOwnerName(project)}
            />
          ))}
        </ResourceList>
      )}

      <CreateProjectDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        preferredOrganizationId={owner === "personal" ? "" : owner}
        onCreated={setCreatedProject}
      />
    </>
  )
}
