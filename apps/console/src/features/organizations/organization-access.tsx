import { useRef, useState } from "react"
import { Link } from "react-router-dom"
import { useTranslation } from "react-i18next"
import { Button } from "@sb0rka/ui"
import { SlideIn } from "@/components/motion/page-entrance"
import type { ProjectMember, ProjectResponse } from "@/features/projects/api"
import { useProjectRosters, useProjects } from "@/features/projects/hooks"
import { ProjectRoleBadge } from "@/features/projects/components/project-role-badge"
import { projectMemberPermissions, type ProjectMemberPermissions } from "@/features/projects/project-member-roles"
import { useProjectMemberActions } from "@/features/projects/use-project-member-actions"
import type { OrganizationMember } from "./api"
import { OptionMenu, OrganizationLoadError, OrganizationStatus } from "./components"
import { GrantProjectAccessDialog } from "./grant-project-access-dialog"
import { useOrganizationMembers } from "./hooks"
import { OrganizationTable } from "./organization-table"
import { projectsAvailableToGrant, projectsWithAssignableRoles } from "./project-access-eligibility"

export function OrganizationAccess({ id, userId }: { id: string; userId: string }) {
  const { t } = useTranslation()
  const [projectFilter, setProjectFilter] = useState("")
  const [memberFilter, setMemberFilter] = useState("")
  const [grantOpen, setGrantOpen] = useState(false)
  const heading = useRef<HTMLHeadingElement>(null)
  const grantButton = useRef<HTMLButtonElement>(null)
  const projectList = useProjects()
  const projects = projectList.data?.projects.filter((project) => project.owner_subject_id === id) ?? []
  const organization = useOrganizationMembers(projects.length > 0 ? id : "")
  const rosters = useProjectRosters(projects.map((project) => project.public_id))

  const manageableProjects = projectsWithAssignableRoles(projects, rosters, userId)
  const recipients = projectList.isSuccess && organization.isSuccess
    ? organization.data.members.flatMap((member) => {
        const available = projectsAvailableToGrant(manageableProjects, member.user_id, userId)
        return available.length > 0 ? [{ member, projects: available }] : []
      })
    : []

  const identities = new Map(
    organization.data?.members.map((member) => [member.user_id, member]),
  )
  const selectedProject = projects.find((project) => project.public_id === projectFilter)
  const memberIds = new Set(
    rosters.flatMap((roster) => roster.isSuccess ? roster.data.members.map((member) => member.subject_id) : []),
  )
  if (memberFilter) memberIds.add(memberFilter)
  const memberOptions = Array.from(memberIds, (value) => {
    const identity = identities.get(value)
    const label = identity?.username && identity.email
      ? `${identity.username} (${identity.email})`
      : identity?.username || identity?.email || value
    return { value, label }
  }).sort((left, right) => left.label.localeCompare(right.label))
  const visibleRosters = projects
    .map((project, index) => ({ project, roster: rosters[index] }))
    .filter(({ project }) => !selectedProject || project.public_id === selectedProject.public_id)
    .map(({ project, roster }) => {
      const members = roster.isSuccess ? roster.data.members : []
      const getPermissions = projectMemberPermissions(members, userId)
      const rows = members
        .filter((member) => !memberFilter || member.subject_id === memberFilter)
        .map((member) => ({ member, permissions: getPermissions(member) }))
      return { project, roster, rows }
    })
  const noMatches = memberFilter && visibleRosters.every(({ roster, rows }) =>
    roster.isSuccess && rows.length === 0,
  )
  const hasActions = visibleRosters.some(({ rows }) =>
    rows.some(({ permissions }) => permissions.canRevoke || permissions.editRoles.length > 0),
  )
  const displayedRosters = visibleRosters.filter(({ roster, rows }) =>
    !memberFilter || !roster.isSuccess || rows.length > 0,
  )

  const table = (
    <OrganizationTable
      label={t("organizations.access.heading")}
      compact
      filter={projects.length > 0 && (
        <div className="flex flex-wrap items-center gap-3">
          <div className="w-full min-w-0 sm:w-60">
            <OptionMenu
              id="organization-access-project"
              label={t("organizations.access.filterByProject")}
              value={selectedProject?.public_id ?? ""}
              options={[
                { value: "", label: t("projects.allProjects") },
                ...projects.map((project) => ({ value: project.public_id, label: project.name })),
              ]}
              onChange={setProjectFilter}
            />
          </div>
          <div className="w-full min-w-0 sm:w-60">
            <OptionMenu
              id="organization-access-member"
              label={t("organizations.access.filterByMember")}
              value={memberFilter}
              options={[{ value: "", label: t("organizations.access.allMembers") }, ...memberOptions]}
              disabled={memberOptions.length === 0}
              onChange={setMemberFilter}
            />
          </div>
          {organization.isError && (
            <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground" role="status">
              {t("projects.members.organizationLoadError")}
              <Button size="sm" variant="outline" disabled={organization.isFetching} onClick={() => void organization.refetch()}>
                {t("organizations.retry")}
              </Button>
            </div>
          )}
        </div>
      )}
      headings={
        <>
          <th scope="col" className="w-[30%] !px-2 md:!px-4">{t("projects.fallbackProject")}</th>
          <th scope="col" className="!px-2 md:!px-4">{t("projects.members.account")}</th>
          <th scope="col" className="w-20 !px-2 md:w-28 md:!px-4">{t("projects.members.role")}</th>
          {hasActions && (
            <th scope="col" className="w-11 lg:w-60">
              <span className="sr-only">{t("organizations.members.actions")}</span>
            </th>
          )}
        </>
      }
      emptyMessage={projects.length === 0
        ? t("organizations.access.empty")
        : noMatches ? t("organizations.noResults") : undefined}
    >
      {displayedRosters.map(({ project, roster, rows }, index) => (
        <ProjectAccessRows
          key={project.public_id}
          project={project}
          userId={userId}
          identities={identities}
          roster={roster}
          rows={rows}
          hasActions={hasActions}
          startsProject={index > 0}
        />
      ))}
    </OrganizationTable>
  )

  return (
    <div className="flex w-full min-h-0 flex-1 flex-col gap-6">
      <SlideIn className="flex shrink-0 flex-wrap items-center justify-between gap-3">
        <h1 ref={heading} tabIndex={-1} className="text-2xl font-semibold tracking-tight">
          {t("organizations.access.heading")}
        </h1>
        {recipients.length > 0 && (
          <Button ref={grantButton} onClick={() => setGrantOpen(true)}>
            {t("organizations.projectAccess.grant")}
          </Button>
        )}
      </SlideIn>
      {projectList.isPending ? (
        <OrganizationStatus loading />
      ) : projectList.isError ? (
        <OrganizationLoadError retry={() => void projectList.refetch()} />
      ) : table}
      {grantOpen && (
        <GrantProjectAccessDialog
          recipients={recipients}
          initialMemberId={memberFilter}
          initialProjectId={selectedProject?.public_id}
          close={() => setGrantOpen(false)}
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            const focusTarget = grantButton.current ?? heading.current
            focusTarget?.focus()
          }}
        />
      )}
    </div>
  )
}

function ProjectAccessRows({
  project,
  userId,
  identities,
  roster,
  rows,
  hasActions,
  startsProject,
}: {
  project: ProjectResponse
  userId: string
  identities: Map<string, OrganizationMember>
  roster: ReturnType<typeof useProjectRosters>[number]
  rows: { member: ProjectMember; permissions: ProjectMemberPermissions }[]
  hasActions: boolean
  startsProject: boolean
}) {
  const { t } = useTranslation()
  const { renderActions } = useProjectMemberActions(project, "inline")
  const projectLink = (
    <Link
      to={`/projects/${project.public_id}?tab=members`}
      className="rounded-sm font-medium underline decoration-muted-foreground underline-offset-4 [overflow-wrap:anywhere] hover:decoration-current focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring"
    >
      {project.name}
    </Link>
  )

  if (rows.length > 0) {
    return rows.map(({ member, permissions }, index) => {
      const identity = identities.get(member.subject_id)
      const name = identity?.username || identity?.email || member.subject_id
      return (
        <tr key={member.subject_id} data-project-start={startsProject && index === 0 ? "" : undefined}>
          <td className="!px-2 md:!px-4">{projectLink}</td>
          <td className="!px-2 md:!px-4">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="min-w-0 [overflow-wrap:anywhere]">{name}</span>
              {member.subject_id === userId && (
                <span className="text-xs text-muted-foreground">{t("organizations.access.you")}</span>
              )}
            </div>
            {identity?.email && identity.email !== name && (
              <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">{identity.email}</p>
            )}
          </td>
          <td className="!px-2 md:!px-4"><ProjectRoleBadge role={member.role} /></td>
          {hasActions && (
            <td className="text-right !px-1 !py-1 lg:!px-2">{renderActions(member, name, permissions)}</td>
          )}
        </tr>
      )
    })
  }

  return (
    <tr data-project-start={startsProject ? "" : undefined}>
      <td className="!px-2 md:!px-4">{projectLink}</td>
      <td colSpan={hasActions ? 3 : 2} className="text-muted-foreground">
        {roster.isError ? (
          <div className="flex flex-wrap items-center gap-2">
            <span role="status">{t("projects.members.loadError")}</span>
            <Button size="sm" variant="outline" disabled={roster.isFetching} onClick={() => void roster.refetch()}>
              {t("organizations.retry")}
            </Button>
          </div>
        ) : roster.isPending ? (
          <span role="status">{t("common.loading")}</span>
        ) : (
          t("projects.members.empty")
        )}
      </td>
    </tr>
  )
}
