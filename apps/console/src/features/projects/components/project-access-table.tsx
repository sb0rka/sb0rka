import { Fragment, useId, type ReactNode } from "react"
import { Link } from "react-router-dom"
import { useTranslation } from "react-i18next"
import { Button, cn } from "@sb0rka/ui"
import { MiddleEllipsis } from "@/components/middle-ellipsis"
import { OptionMenu } from "@/features/organizations/components"
import { focusMemberFilterAfterRemoval, memberActionFocusTarget } from "@/features/organizations/member-action-focus"
import { MobileMemberRow } from "@/features/organizations/mobile-member-row"
import { OrganizationTable } from "@/features/organizations/organization-table"
import { useMemberTableLayout, type MemberTableTier } from "@/features/organizations/use-member-table-layout"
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

function accessColumnWidths(
  tier: MemberTableTier,
  spacious: boolean,
  ru: boolean,
  hasEditRole: boolean,
) {
  const compact = tier === "compact"
  const role = ru
    ? !hasEditRole
      ? compact ? "w-36" : "w-40"
      : tier === "full"
        ? spacious ? "w-[17rem]" : "w-[16.5rem]"
        : compact ? "w-[11.5rem]" : "w-48"
    : !hasEditRole
      ? compact ? "w-[5.75rem]" : "w-[6.75rem]"
      : tier === "full"
        ? spacious ? "w-52" : "w-[12.5rem]"
        : compact ? "w-[8.25rem]" : "w-[8.5rem]"
  return {
    role,
    // Longest line is "DD-MM-YYYY"; the time sits under it. Extra ch keeps a wrapped header word intact.
    date: spacious ? "w-[calc(12ch+2rem)]" : "w-[calc(12ch+1.5rem)]",
    actions: tier === "full"
      ? ru
        ? spacious ? "w-40" : "w-[9.5rem]"
        : spacious ? "w-36" : "w-[8.5rem]"
      : compact ? "w-[3.75rem]" : "w-16",
  }
}

function DateTimeValue({ value }: { value: string }) {
  const formatted = formatDateTime(value)
  const space = formatted.indexOf(" ")
  if (space === -1) return <time dateTime={value}>{formatted}</time>
  return (
    <time dateTime={value} className="flex flex-col tabular-nums leading-4">
      <span>{formatted.slice(0, space)}</span>
      <span>{formatted.slice(space + 1)}</span>
    </time>
  )
}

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
  projectFilterId?: string
  actionsAboveFilters?: boolean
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
  projectFilterId,
  actionsAboveFilters = false,
  toolbarActions,
}: ProjectAccessTableProps) {
  const { t, i18n } = useTranslation()
  const { containerRef, tier, isList, showMetadataColumns, showActionLabels, spacious } =
    useMemberTableLayout(showProjects ? "access" : "projectMembers")
  const metaText = spacious ? "text-sm" : "text-xs"
  const ru = (i18n.resolvedLanguage ?? i18n.language).startsWith("ru")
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
  const hasEditRole = displayedRosters.some(({ rows }) =>
    rows.some(({ permissions }) => permissions.editRoles.length > 0),
  )
  const widths = accessColumnWidths(tier, spacious, ru, hasEditRole)
  const filterIds = projectFilterId ? [memberFilterId, projectFilterId] : [memberFilterId]
  const rosterGroups = displayedRosters.map(({ project, roster, rows }) => (
    <ProjectAccessRows
      key={project.public_id}
      project={project}
      userId={userId}
      identities={identities}
      roster={roster}
      rows={rows}
      showProject={showProjects}
      showMetadataColumns={showMetadataColumns}
      showActionLabels={showActionLabels}
      metaText={metaText}
      hasRevokeAction={hasRevokeAction}
      mobileFilterIds={isList ? filterIds : undefined}
    />
  ))

  return (
    <OrganizationTable
      label={label}
      grouped
      containerRef={containerRef}
      layoutTier={tier}
      spacious={spacious}
      fitColumns
      mobileList={isList ? (
        <div className={cn(showProjects && "divide-y divide-border border-t border-border")}>
          {rosterGroups}
        </div>
      ) : undefined}
      filter={rosters.length > 0 && (
        <div className={cn(
          "flex flex-wrap items-center gap-3",
          isList && projectFilter && [
            "grid grid-cols-2 gap-2",
            "[&>div>button]:gap-1 [&>div>button]:px-2",
            "[&>div>button>svg]:shrink-0",
            "max-[360px]:[&>div>button]:px-1.5 max-[360px]:[&>div>button]:text-xs",
          ],
        )}>
          {actionsAboveFilters && toolbarActions}
          {projectFilter && (
            <div className={cn("min-w-0", isList ? "w-full" : "w-60")}>{projectFilter}</div>
          )}
          <div className={cn("min-w-0", isList || actionsAboveFilters ? "w-full" : "w-60")}>
            <OptionMenu
              id={memberFilterId}
              label={t("organizations.access.filterByMember")}
              value={memberFilter}
              options={[{ value: "", label: t("organizations.access.allMembers") }, ...memberOptions]}
              disabled={memberOptions.length === 0}
              onChange={onMemberFilterChange}
            />
          </div>
          {!actionsAboveFilters && toolbarActions}
        </div>
      )}
      headings={
        <>
          {showProjects && (
            <th scope="col">
              {t("projects.fallbackProject")}
            </th>
          )}
          <th scope="col" className="w-[1%] whitespace-nowrap">
            {t("projects.members.account")}
          </th>
          <th scope="col" className={cn("whitespace-nowrap", widths.role)}>
            {t("projects.members.role")}
          </th>
          {showMetadataColumns && (
            <th scope="col" className={cn("tabular-nums", metaText, widths.date)}>
              {t("projects.members.addedAt")}
            </th>
          )}
          {showMetadataColumns && (
            <th scope="col" className={cn("tabular-nums", metaText, widths.date)}>
              {t("common.labels.updatedAt")}
            </th>
          )}
          {hasRevokeAction && (
            <th scope="col" className={widths.actions}>
              <span className="sr-only">{t("organizations.members.actions")}</span>
            </th>
          )}
        </>
      }
      emptyMessage={rosters.length === 0
        ? t("organizations.access.empty")
        : displayedRosters.length === 0 ? t("organizations.noResults") : undefined}
    >
      {isList ? null : rosterGroups}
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
  showMetadataColumns,
  showActionLabels,
  metaText,
  hasRevokeAction,
  mobileFilterIds,
}: ProjectAccessRoster & {
  userId: string | undefined
  identities: MemberIdentities
  rows: ProjectAccessRow[]
  showProject: boolean
  showMetadataColumns: boolean
  showActionLabels: boolean
  metaText: string
  hasRevokeAction: boolean
  mobileFilterIds?: string[]
}) {
  const { t } = useTranslation()
  const projectHeadingId = useId()
  const { busy, editRole, revoke, renderInlineActions, renderRoleDialog } = useProjectMemberActions(project)
  const projectLink = (
    <Link
      to={`/projects/${project.public_id}?tab=members`}
      className="rounded-sm break-words underline decoration-muted-foreground underline-offset-4 [overflow-wrap:anywhere] hover:decoration-current focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring"
    >
      {project.name}
    </Link>
  )
  const status = rows.length === 0 && (
    roster.isError ? (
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
    )
  )
  const displayRows = rows.map(({ member, permissions }) => {
    const identity = identities.get(member.subject_id)
    const email = identity?.email
    return { member, permissions, email, name: identity?.username || email || member.subject_id }
  })

  if (mobileFilterIds) {
    const removeLabel = t(showProject ? "projects.members.removeFromProject" : "projects.members.revoke")
    const content = status ? (
      <div className="border-t border-border py-3 text-sm text-muted-foreground">{status}</div>
    ) : (
      <ul className="divide-y divide-border/60 border-t border-border">
        {displayRows.map(({ member, permissions, name, email }) => {
          const subjectId = member.subject_id
          return (
            <Fragment key={subjectId}>
              <MobileMemberRow
                name={name}
                email={email}
                selfLabel={subjectId === userId ? t("organizations.access.you") : undefined}
                role={<ProjectRoleBadge role={member.role} nowrap />}
                actionLabel={t("projects.members.actionsFor", { name, project: project.name })}
                actions={[
                  ...(permissions.editRoles.length > 0 ? [{
                    label: t("organizations.members.changeRole"),
                    disabled: busy,
                    select: (trigger: HTMLButtonElement) => editRole(
                      subjectId, () => memberActionFocusTarget(trigger, ...mobileFilterIds),
                    ),
                  }] : []),
                  ...(permissions.canRevoke ? [{
                    label: removeLabel,
                    disabled: busy,
                    destructive: true,
                    select: (trigger: HTMLButtonElement) => void revoke(
                      subjectId,
                      name,
                      () => memberActionFocusTarget(trigger, ...mobileFilterIds),
                      removeLabel,
                      () => focusMemberFilterAfterRemoval(trigger, ...mobileFilterIds),
                    ),
                  }] : []),
                ]}
              />
              {renderRoleDialog(member, name, permissions.editRoles)}
            </Fragment>
          )
        })}
      </ul>
    )

    if (!showProject) return content

    return (
      <section aria-labelledby={projectHeadingId}>
        <h2 id={projectHeadingId} className="bg-muted/30 py-3 text-sm font-semibold [&_a:focus-visible]:-outline-offset-2">
          {projectLink}
        </h2>
        {content}
      </section>
    )
  }

  const projectHeader = showProject && (
    <th scope="rowgroup" rowSpan={Math.max(rows.length, 1)} className="min-w-0 overflow-hidden align-top font-medium [overflow-wrap:anywhere]">
      {projectLink}
    </th>
  )
  const memberColSpan = 2 + (showMetadataColumns ? 2 : 0) + (hasRevokeAction ? 1 : 0)

  if (rows.length === 0) {
    return (
      <tbody>
        <tr>
          {projectHeader}
          <td colSpan={memberColSpan} className="text-muted-foreground">
            {status}
          </td>
        </tr>
      </tbody>
    )
  }

  return (
    <tbody>
      {displayRows.map(({ member, permissions, email, name }, index) => {
        const { changeRole, revokeAccess } = renderInlineActions(member, name, permissions, showActionLabels)
        return (
          <tr key={member.subject_id}>
            {index === 0 && projectHeader}
            <td className="w-[1%] whitespace-nowrap">
              <div className="inline-block max-w-[min(24rem,30cqw)] overflow-hidden align-top whitespace-normal">
                <div>
                  {name === email ? (
                    <span className="inline-flex max-w-full min-w-0 items-baseline">
                      <MiddleEllipsis text={name} />
                      {member.subject_id === userId && (
                        <span className="ml-1.5 shrink-0 whitespace-nowrap text-xs text-muted-foreground">
                          {t("organizations.access.you")}
                        </span>
                      )}
                    </span>
                  ) : (
                    <span className="[overflow-wrap:anywhere]">
                      {name}
                      {member.subject_id === userId && (
                        <span className="ml-1.5 whitespace-nowrap text-xs text-muted-foreground">
                          {t("organizations.access.you")}
                        </span>
                      )}
                    </span>
                  )}
                </div>
                {email && email !== name && (
                  <MiddleEllipsis text={email} className="max-w-full text-xs text-muted-foreground" />
                )}
              </div>
            </td>
            <td className="whitespace-nowrap">
              <div className="flex min-w-0 items-center gap-x-1">
                <ProjectRoleBadge role={member.role} nowrap />
                {changeRole}
              </div>
            </td>
            {showMetadataColumns && (
              <td className={cn("text-muted-foreground", metaText)}>
                <DateTimeValue value={member.created_at} />
              </td>
            )}
            {showMetadataColumns && (
              <td className={cn("text-muted-foreground", metaText)}>
                <DateTimeValue value={member.updated_at} />
              </td>
            )}
            {hasRevokeAction && (
              <td className="text-right">{revokeAccess}</td>
            )}
          </tr>
        )
      })}
    </tbody>
  )
}
