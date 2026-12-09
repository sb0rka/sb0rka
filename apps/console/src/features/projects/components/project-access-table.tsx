import { useId, type ReactNode } from "react"
import { Link } from "react-router-dom"
import { useTranslation } from "react-i18next"
import { Button } from "@sb0rka/ui"
import { OptionMenu } from "@/features/organizations/components"
import { OrganizationTable } from "@/features/organizations/organization-table"
import { formatDateTime } from "@/lib/format-date"
import type { ProjectMember, ProjectResponse } from "../api"
import type { useProjectMembers } from "../hooks"
import { projectMemberPermissions, type ProjectMemberPermissions } from "../project-member-roles"
import { useProjectMemberActions } from "../use-project-member-actions"
import { ProjectRoleBadge } from "./project-role-badge"

interface ProjectAccessRoster {
  project: ProjectResponse
  roster: ReturnType<typeof useProjectMembers>
}

interface ProjectAccessRow {
  member: ProjectMember
  permissions: ProjectMemberPermissions
}

type MemberIdentities = ReadonlyMap<string, { username?: string; email?: string }>

interface ProjectAccessTableProps {
  label: string
  rosters: ProjectAccessRoster[]
  identities: MemberIdentities
  userId: string | undefined
  memberFilter: string
  onMemberFilterChange: (value: string) => void
  showProjects?: boolean
  selectedProjectId?: string
  projectFilter?: ReactNode
  toolbarActions?: ReactNode
}

export function ProjectAccessTable({
  label,
  rosters,
  identities,
  userId,
  memberFilter,
  onMemberFilterChange,
  showProjects = false,
  selectedProjectId,
  projectFilter,
  toolbarActions,
}: ProjectAccessTableProps) {
  const { t } = useTranslation()
  const memberFilterId = useId()
  const memberIds = new Set(
    rosters.flatMap(({ roster }) => roster.isSuccess ? roster.data.members.map((member) => member.subject_id) : []),
  )
  if (memberFilter) memberIds.add(memberFilter)
  const memberOptions = Array.from(memberIds, (value) => {
    const identity = identities.get(value)
    const label = identity?.username && identity.email
      ? `${identity.username} (${identity.email})`
      : identity?.username || identity?.email || value
    return { value, label }
  }).sort((left, right) => left.label.localeCompare(right.label))
  const visibleRosters = rosters
    .filter(({ project }) => !selectedProjectId || project.public_id === selectedProjectId)
    .map(({ project, roster }) => {
      const members = roster.isSuccess ? roster.data.members : []
      const getPermissions = projectMemberPermissions(members, userId)
      const rows = members
        .filter((member) => !memberFilter || member.subject_id === memberFilter)
        .map((member) => ({ member, permissions: getPermissions(member) }))
      return { project, roster, rows }
    })
  const displayedRosters = visibleRosters.filter(({ roster, rows }) =>
    !memberFilter || !roster.isSuccess || rows.length > 0,
  )
  const hasRevokeAction = displayedRosters.some(({ rows }) =>
    rows.some(({ permissions }) => permissions.canRevoke),
  )

  return (
    <OrganizationTable
      label={label}
      grouped
      filter={rosters.length > 0 && (
        <div className="flex flex-wrap items-center gap-3">
          {projectFilter}
          <div className="w-full min-w-0 sm:w-60">
            <OptionMenu
              id={memberFilterId}
              label={t("organizations.access.filterByMember")}
              value={memberFilter}
              options={[{ value: "", label: t("organizations.access.allMembers") }, ...memberOptions]}
              disabled={memberOptions.length === 0}
              onChange={onMemberFilterChange}
            />
          </div>
          {toolbarActions}
        </div>
      )}
      headings={
        <>
          {showProjects && (
            <th scope="col" className="w-[22%] !px-2 lg:w-[16%] xl:w-40 xl:!px-4 2xl:w-52">
              {t("projects.fallbackProject")}
            </th>
          )}
          <th scope="col" className="w-[41%] !px-2 lg:w-[23%] xl:w-60 xl:!px-4 2xl:w-72">{t("projects.members.account")}</th>
          <th scope="col" className="!px-2 xl:!px-4">{t("projects.members.role")}</th>
          <th scope="col" className="hidden w-[5.5rem] !px-2 text-xs lg:table-cell xl:w-32 xl:text-sm 2xl:w-36">
            {t("projects.members.addedAt")}
          </th>
          <th scope="col" className="hidden w-[5.5rem] !px-2 text-xs lg:table-cell xl:w-32 xl:text-sm 2xl:w-36">
            {t("common.labels.updatedAt")}
          </th>
          {hasRevokeAction && (
            <th scope="col" className="w-11 lg:w-36">
              <span className="sr-only">{t("organizations.members.actions")}</span>
            </th>
          )}
        </>
      }
      emptyMessage={rosters.length === 0
        ? t("organizations.access.empty")
        : displayedRosters.length === 0 ? t("organizations.noResults") : undefined}
    >
      {displayedRosters.map(({ project, roster, rows }) => (
        <ProjectAccessRows
          key={project.public_id}
          project={project}
          userId={userId}
          identities={identities}
          roster={roster}
          rows={rows}
          showProject={showProjects}
          hasRevokeAction={hasRevokeAction}
        />
      ))}
    </OrganizationTable>
  )
}

function ProjectAccessRows({
  project,
  userId,
  identities,
  roster,
  rows,
  showProject,
  hasRevokeAction,
}: ProjectAccessRoster & {
  userId: string | undefined
  identities: MemberIdentities
  rows: ProjectAccessRow[]
  showProject: boolean
  hasRevokeAction: boolean
}) {
  const { t } = useTranslation()
  const { renderInlineActions } = useProjectMemberActions(project)
  const projectHeader = showProject && (
    <th scope="rowgroup" rowSpan={Math.max(rows.length, 1)} className="align-top font-medium !px-2 xl:!px-4">
      <Link
        to={`/projects/${project.public_id}?tab=members`}
        className="rounded-sm underline decoration-muted-foreground underline-offset-4 [overflow-wrap:anywhere] hover:decoration-current focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring"
      >
        {project.name}
      </Link>
    </th>
  )

  if (rows.length === 0) {
    return (
      <tbody>
        <tr>
          {projectHeader}
          <td colSpan={hasRevokeAction ? 3 : 2} className="text-muted-foreground !px-2 md:!px-4">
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
          <td colSpan={2} className="hidden lg:table-cell" />
        </tr>
      </tbody>
    )
  }

  return (
    <tbody>
      {rows.map(({ member, permissions }, index) => {
        const identity = identities.get(member.subject_id)
        const email = identity?.email
        const name = identity?.username || email || member.subject_id
        const { changeRole, revokeAccess } = renderInlineActions(member, name, permissions)
        return (
          <tr key={member.subject_id}>
            {index === 0 && projectHeader}
            <td className="!px-2 xl:!px-4">
              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  className={name === email ? "min-w-0 truncate" : "min-w-0 [overflow-wrap:anywhere]"}
                  title={name === email ? email : undefined}
                >
                  {name}
                </span>
                {member.subject_id === userId && (
                  <span className="text-xs text-muted-foreground">{t("organizations.access.you")}</span>
                )}
              </div>
              {email && email !== name && (
                <p className="truncate text-xs text-muted-foreground" title={email}>{email}</p>
              )}
            </td>
            <td className="!px-2 !py-2 xl:!px-4">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <ProjectRoleBadge role={member.role} />
                {changeRole}
              </div>
            </td>
            <td className="hidden !px-2 text-xs tabular-nums text-muted-foreground lg:table-cell">
              <time dateTime={member.created_at}>{formatDateTime(member.created_at)}</time>
            </td>
            <td className="hidden !px-2 text-xs tabular-nums text-muted-foreground lg:table-cell">
              <time dateTime={member.updated_at}>{formatDateTime(member.updated_at)}</time>
            </td>
            {hasRevokeAction && (
              <td className="text-right !px-1 !py-1 lg:!px-2">{revokeAccess}</td>
            )}
          </tr>
        )
      })}
    </tbody>
  )
}
