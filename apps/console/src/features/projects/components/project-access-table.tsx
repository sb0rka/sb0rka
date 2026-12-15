import { Fragment, useId, useState, useSyncExternalStore, type ReactNode } from "react"
import { Link } from "react-router-dom"
import { useTranslation } from "react-i18next"
import {
  Button,
  Card,
  CardContent,
  cn,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  highlightSearchMatch,
  SearchField,
  useSearchByName,
  useSearchQuery,
  useSearchRegistration,
} from "@sb0rka/ui"
import { SlideIn } from "@/components/motion/page-entrance"
import { OptionMenu } from "@/features/organizations/components"
import { focusMemberFilterAfterRemoval, memberActionFocusTarget } from "@/features/organizations/member-action-focus"
import { MemberRowActionMenu, type MemberMenuAction } from "@/features/organizations/member-row-action-menu"
import { MobileMemberRow } from "@/features/organizations/mobile-member-row"
import { formatDateTime } from "@/lib/format-date"
import type { ProjectMember, ProjectResponse } from "../api"
import type { useProjectMembers } from "../hooks"
import { projectMemberPermissions, projectRoleRank, type ProjectMemberPermissions } from "../project-member-roles"
import { useProjectMemberActions } from "../use-project-member-actions"
import {
  AccessSortHeader,
  AccessSortMenu,
  type AccessSortColumn,
  type MemberSortColumn,
  type SortDirection,
} from "./project-access-sort-controls"
import { ProjectRoleBadge } from "./project-role-badge"

interface ProjectAccessRoster {
  project: ProjectResponse
  roster: ReturnType<typeof useProjectMembers>
}

interface ProjectAccessRow {
  member: ProjectMember
  permissions: ProjectMemberPermissions
  name: string
  email?: string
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
  projectFilterId?: string
  toolbarStatus?: ReactNode
}

const desktopQuery = "(min-width: 768px)"

function subscribeToDesktopWidth(onChange: () => void) {
  const query = window.matchMedia(desktopQuery)
  query.addEventListener("change", onChange)
  return () => query.removeEventListener("change", onChange)
}

const headerClass = "flex h-10 min-w-0 items-center border-b border-border bg-card px-3 text-sm font-medium text-muted-foreground"
const cellClass = "flex min-w-0 items-center px-3 py-2 text-sm group-hover:bg-muted/50"

// Each project group shares the table's columns so its project cell can span the member rows.
const gridClass = cn(
  "grid min-w-0 grid-cols-[var(--project-column,)_minmax(0,1fr)_minmax(0,var(--role-column))_var(--added-column,)_var(--updated-column,)_var(--actions-column,)]",
  "[--role-column:max-content] min-[1200px]:[--role-column:1fr] min-[1200px]:[--added-column:minmax(0,1fr)]",
)
const accessGridColumns = cn(
  "[--project-column:minmax(0,1fr)]",
  "min-[1100px]:[--added-column:max-content] min-[1100px]:[&_[data-added-column]]:flex",
  "min-[1400px]:[--updated-column:minmax(0,1fr)] min-[1400px]:[&_[data-updated-column]]:flex",
)
const projectMembersGridColumns = cn(
  "min-[900px]:[--added-column:max-content] min-[900px]:[&_[data-added-column]]:flex",
  "min-[1200px]:[--updated-column:minmax(0,1fr)] min-[1200px]:[&_[data-updated-column]]:flex",
)
const rowGroupClass = "col-span-full grid grid-cols-subgrid"

interface MemberSort {
  column: MemberSortColumn
  direction: SortDirection
}

function toggleSortDirection(direction: SortDirection): SortDirection {
  return direction === "ascending" ? "descending" : "ascending"
}

function compareAccessDates(left: string, right: string, order: number) {
  const leftTime = Date.parse(left)
  const rightTime = Date.parse(right)
  if (Number.isNaN(leftTime)) return Number.isNaN(rightTime) ? 0 : 1
  if (Number.isNaN(rightTime)) return -1
  return (leftTime - rightTime) * order
}

function compareMemberRows(
  left: ProjectAccessRow,
  right: ProjectAccessRow,
  sort: MemberSort,
  compareNames: Intl.Collator["compare"],
) {
  const order = sort.direction === "ascending" ? 1 : -1
  switch (sort.column) {
    case "member":
      return compareNames(left.name, right.name) * order
    case "role":
      return (projectRoleRank[left.member.role] - projectRoleRank[right.member.role]) * order
    case "added":
      return compareAccessDates(left.member.created_at, right.member.created_at, order)
    case "updated":
      return compareAccessDates(left.member.updated_at, right.member.updated_at, order)
  }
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
  toolbarStatus,
}: ProjectAccessTableProps) {
  const { t, i18n } = useTranslation()
  const search = useSearchQuery().trim()
  const searchLabel = showProjects
    ? t("organizations.access.searchPlaceholder")
    : t("organizations.members.searchPlaceholder")
  useSearchRegistration(rosters.length > 0 ? {
    placeholder: searchLabel,
    label: searchLabel,
    clearLabel: t("common.a11y.clearSearch"),
  } : null)
  const [projectSort, setProjectSort] = useState<SortDirection>()
  const [memberSort, setMemberSort] = useState<MemberSort>()
  const desktop = useSyncExternalStore(
    subscribeToDesktopWidth,
    () => window.matchMedia(desktopQuery).matches,
    () => false,
  )
  const memberFilterId = useId()
  const memberSortDescriptionId = useId()
  const sortDescriptionId = showProjects ? memberSortDescriptionId : undefined
  const sortColumns: { column: AccessSortColumn; label: string }[] = [
    { column: "member", label: t("projects.members.account") },
    { column: "role", label: t("projects.members.role") },
    { column: "added", label: t("projects.members.addedAt") },
    { column: "updated", label: t("common.labels.updatedAt") },
  ]
  if (showProjects) sortColumns.unshift({ column: "project", label: t("projects.fallbackProject") })
  const sortItems = sortColumns.map((item) => ({
    ...item,
    direction: item.column === "project"
      ? projectSort
      : memberSort?.column === item.column ? memberSort.direction : undefined,
  }))
  const primarySortColumn = showProjects && projectSort ? "project" : memberSort?.column

  function handleSort(column: AccessSortColumn) {
    if (column === "project") {
      setProjectSort((current) => current ? toggleSortDirection(current) : "ascending")
    } else {
      setMemberSort((current) => ({
        column,
        direction: current?.column === column
          ? toggleSortDirection(current.direction)
          : column === "member" ? "ascending" : "descending",
      }))
    }
  }

  function resetSort() {
    setProjectSort(undefined)
    setMemberSort(undefined)
  }

  function memberIdentity(subjectId: string) {
    const identity = identities.get(subjectId)
    return {
      name: identity?.username || identity?.email || subjectId,
      email: identity?.email,
    }
  }

  const memberIds = new Set(
    rosters.flatMap(({ roster }) => roster.isSuccess ? roster.data.members.map((member) => member.subject_id) : []),
  )
  if (memberFilter) memberIds.add(memberFilter)
  const memberOptions = Array.from(memberIds, (value) => {
    const { name, email } = memberIdentity(value)
    const label = email && email !== name ? `${name} (${email})` : name
    return { value, label, name, email }
  }).sort((left, right) => left.label.localeCompare(right.label))
  const matchingMembers = useSearchByName(search ? memberOptions : [], ({ name, email }) => [name, email])
  const matchingProjects = useSearchByName(search && showProjects ? rosters : [], ({ project }) => [project.name])
  const matchingMemberIds = new Set(matchingMembers.map(({ value }) => value))
  const matchingProjectIds = new Set(matchingProjects.map(({ project }) => project.public_id))
  const { compare: compareNames } = new Intl.Collator(i18n.resolvedLanguage, { numeric: true, sensitivity: "base" })
  const displayedRosters = rosters
    .filter(({ project }) => !selectedProjectId || project.public_id === selectedProjectId)
    .map(({ project, roster }) => {
      const members = roster.isSuccess ? roster.data.members : []
      const getPermissions = projectMemberPermissions(members, userId)
      const projectMatches = !search || matchingProjectIds.has(project.public_id)
      const rows = members
        .filter(({ subject_id }) =>
          (!memberFilter || subject_id === memberFilter) && (projectMatches || matchingMemberIds.has(subject_id)),
        )
        .map((member) => ({
          member,
          permissions: getPermissions(member),
          ...memberIdentity(member.subject_id),
        }))
      if (memberSort) rows.sort((left, right) => compareMemberRows(left, right, memberSort, compareNames))
      return { project, roster, rows, projectMatches }
    })
    .filter(({ roster, rows, projectMatches }) =>
      !roster.isSuccess || rows.length > 0 || (!memberFilter && projectMatches),
    )
  if (showProjects && projectSort) {
    const order = projectSort === "ascending" ? 1 : -1
    displayedRosters.sort((left, right) => compareNames(left.project.name, right.project.name) * order)
  }

  const hasActions = displayedRosters.some(({ rows }) =>
    rows.some(({ permissions }) => permissions.canRevoke || permissions.editRoles.length > 0),
  )
  const filterIds = projectFilterId ? [memberFilterId, projectFilterId] : [memberFilterId]
  const emptyMessage = rosters.length === 0
    ? t("organizations.access.empty")
    : displayedRosters.length === 0 ? t("organizations.noResults") : undefined

  return (
    <SlideIn className="w-full min-w-0">
      <Card className="w-full min-w-0 overflow-hidden max-md:rounded-none max-md:border-0 max-md:bg-transparent max-md:shadow-none">
        <CardContent className="flex w-full min-w-0 flex-col p-0">
          {rosters.length > 0 && (
            <div className="flex shrink-0 flex-col gap-2 pb-3 md:px-4 md:pt-4">
              <SearchField variant="inline" className="md:hidden" inputClassName="h-11 text-base" />
              <div className="flex flex-col gap-2 md:flex-row md:flex-wrap md:items-center md:gap-3">
                <div className="flex min-w-0 items-center gap-2 md:contents">
                  <div className={cn("min-w-0 flex-1 md:contents", projectFilter && "grid grid-cols-2 gap-2 max-md:[&_button]:gap-1 max-md:[&_button]:px-2 max-md:[&_button>svg]:shrink-0")}>
                    {projectFilter && <div className="min-w-0 md:w-60">{projectFilter}</div>}
                    <div className="min-w-0 md:w-60">
                      <OptionMenu
                        id={memberFilterId}
                        label={t("organizations.access.filterByMember")}
                        value={memberFilter}
                        options={[{ value: "", label: t("organizations.access.allMembers") }, ...memberOptions]}
                        disabled={memberOptions.length === 0}
                        onChange={onMemberFilterChange}
                      />
                    </div>
                  </div>
                  {!desktop && (
                    <AccessSortMenu
                      columns={sortItems}
                      descriptionId={sortDescriptionId}
                      onSort={handleSort}
                      onReset={resetSort}
                    />
                  )}
                </div>
                {sortDescriptionId && (
                  <span id={sortDescriptionId} className="sr-only">{t("organizations.access.sortWithinProjects")}</span>
                )}
              </div>
              {toolbarStatus}
            </div>
          )}

          <div className="w-full min-w-0 md:px-4 md:pb-4">
            {emptyMessage ? (
              <p className="py-8 text-sm text-muted-foreground md:px-3">{emptyMessage}</p>
            ) : (
              <div
                role={desktop ? "table" : undefined}
                aria-label={desktop ? label : undefined}
                className={desktop ? cn(
                  gridClass,
                  showProjects ? accessGridColumns : projectMembersGridColumns,
                  hasActions && "[--actions-column:2.75rem]",
                ) : undefined}
              >
                {desktop && (
                  <div role="rowgroup" className={rowGroupClass}>
                    <div role="row" className="contents">
                      {sortItems.map((item) => (
                        <AccessSortHeader
                          key={item.column}
                          item={item}
                          primary={item.column === primarySortColumn}
                          descriptionId={item.column === "project" ? undefined : sortDescriptionId}
                          className={headerClass}
                          onSort={handleSort}
                        />
                      ))}
                      {hasActions && (
                        <div role="columnheader" className={headerClass}>
                          <span className="sr-only">{t("organizations.members.actions")}</span>
                        </div>
                      )}
                    </div>
                  </div>
                )}
                {displayedRosters.map(({ project, roster, rows }, index) => (
                  <ProjectAccessRows
                    key={project.public_id}
                    project={project}
                    roster={roster}
                    rows={rows}
                    userId={userId}
                    showProject={showProjects}
                    desktop={desktop}
                    hasActions={hasActions}
                    filterIds={filterIds}
                    label={label}
                    isLastGroup={index === displayedRosters.length - 1}
                  />
                ))}
              </div>
            )}
          </div>
        </CardContent>
      </Card>
    </SlideIn>
  )
}

function ProjectAccessRows({
  project,
  roster,
  rows,
  userId,
  showProject,
  desktop,
  hasActions,
  filterIds,
  label,
  isLastGroup,
}: ProjectAccessRoster & {
  rows: ProjectAccessRow[]
  userId: string | undefined
  showProject: boolean
  desktop: boolean
  hasActions: boolean
  filterIds: string[]
  label: string
  isLastGroup: boolean
}) {
  const { t } = useTranslation()
  const search = useSearchQuery()
  const projectHeadingId = useId()
  const [details, setDetails] = useState<{ subjectId: string; trigger: HTMLButtonElement } | null>(null)
  const { busy, editRole, revoke, revokeLabel, renderRoleDialog } = useProjectMemberActions(project)
  const projectLink = (
    <Link
      to={`/projects/${project.public_id}?tab=members`}
      title={project.name}
      className={cn(
        "rounded-sm underline decoration-muted-foreground underline-offset-4 [overflow-wrap:anywhere] hover:decoration-current focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring",
        desktop && "line-clamp-2 min-w-0",
      )}
    >
      {highlightSearchMatch(project.name, search)}
    </Link>
  )
  const status = roster.isError ? (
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
  const displayRows = rows.map(({ member, permissions, name, email }) => {
    const subjectId = member.subject_id
    const actions: MemberMenuAction[] = []
    if (permissions.editRoles.length > 0) {
      actions.push({
        label: t("organizations.members.changeRole"),
        disabled: busy,
        select: (trigger) => editRole(subjectId, () => memberActionFocusTarget(trigger, ...filterIds)),
      })
    }
    if (permissions.canRevoke) {
      actions.push({
        label: revokeLabel,
        disabled: busy,
        destructive: true,
        select: (trigger) => void revoke(
          subjectId,
          name,
          () => memberActionFocusTarget(trigger, ...filterIds),
          () => focusMemberFilterAfterRemoval(trigger, ...filterIds),
        ),
      })
    }
    return {
      member,
      permissions,
      name,
      email,
      actions,
      actionLabel: t("projects.members.actionsFor", { name, project: project.name }),
      selfLabel: subjectId === userId ? t("organizations.access.you") : undefined,
    }
  })
  const detailRow = displayRows.find(({ member }) => member.subject_id === details?.subjectId)
  const groupBorder = isLastGroup ? undefined : "border-b border-border"
  const projectCell = showProject && (
    <div
      role="rowheader"
      aria-rowspan={Math.max(rows.length, 1)}
      className={cn("flex min-w-0 items-start px-3 py-2 text-sm font-medium", groupBorder)}
      style={{ gridRowEnd: `span ${Math.max(rows.length, 1)}` }}
    >
      {projectLink}
    </div>
  )
  const mobileContent = !desktop && (rows.length === 0 ? (
    <div className="border-t border-border py-3 text-sm text-muted-foreground">{status}</div>
  ) : (
    <ul
      aria-labelledby={showProject ? projectHeadingId : undefined}
      aria-label={showProject ? undefined : label}
      className="divide-y divide-border border-t border-border"
    >
      {displayRows.map(({ member, name, email, selfLabel, actions, actionLabel }) => (
        <MobileMemberRow
          key={member.subject_id}
          name={name}
          email={email}
          searchQuery={search}
          selfLabel={selfLabel}
          role={<ProjectRoleBadge role={member.role} nowrap />}
          actionLabel={actionLabel}
          actions={[
            {
              label: t("organizations.members.details"),
              select: (trigger) => setDetails({ subjectId: member.subject_id, trigger }),
            },
            ...actions,
          ]}
        />
      ))}
    </ul>
  ))

  return (
    <>
      {desktop ? (
        <div role="rowgroup" className={rowGroupClass}>
          {rows.length === 0 ? (
            <div role="row" className="contents">
              {projectCell}
              <div
                role="cell"
                className={cn("px-3 py-3 text-sm text-muted-foreground", showProject ? "col-start-2 col-end-[-1]" : "col-span-full", groupBorder)}
              >
                {status}
              </div>
            </div>
          ) : displayRows.map(({ member, name, email, selfLabel, actions, actionLabel }, index) => {
            const rowBorder = index === rows.length - 1 ? groupBorder : "border-b border-border"
            return (
              <div key={member.subject_id} role="row" className="group contents">
                {index === 0 && projectCell}
                <div role="cell" className={cn(cellClass, "flex-col items-stretch justify-center", rowBorder)}>
                  <div className="flex min-w-0 items-baseline gap-1.5">
                    <span className="min-w-0 truncate font-medium" title={name}>
                      {highlightSearchMatch(name, search)}
                    </span>
                    {selfLabel && <span className="shrink-0 text-xs text-muted-foreground">{selfLabel}</span>}
                  </div>
                  {email && email !== name && (
                    <p className="truncate text-xs text-muted-foreground" title={email}>
                      {highlightSearchMatch(email, search)}
                    </p>
                  )}
                </div>
                <div role="cell" className={cn(cellClass, "overflow-hidden", rowBorder)}>
                  <ProjectRoleBadge role={member.role} nowrap />
                </div>
                <div role="cell" data-added-column className={cn(cellClass, "hidden", rowBorder)}>
                  <AccessDate value={member.created_at} stackTime={showProject} />
                </div>
                <div role="cell" data-updated-column className={cn(cellClass, "hidden", rowBorder)}>
                  <AccessDate value={member.updated_at} stackTime={showProject} />
                </div>
                {hasActions && (
                  <div role="cell" className={cn(cellClass, "justify-end px-1", rowBorder)}>
                    {actions.length > 0 && <MemberRowActionMenu label={actionLabel} actions={actions} />}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      ) : showProject ? (
        <section aria-labelledby={projectHeadingId} className={groupBorder}>
          <h2 id={projectHeadingId} className="bg-muted/30 py-3 text-sm font-semibold">
            {projectLink}
          </h2>
          {mobileContent}
        </section>
      ) : mobileContent}
      {displayRows.map(({ member, name, permissions }) => (
        <Fragment key={member.subject_id}>
          {renderRoleDialog(member, name, permissions.editRoles)}
        </Fragment>
      ))}
      {details && detailRow && (
        <ProjectMemberDetails
          projectName={project.name}
          member={detailRow.member}
          name={detailRow.name}
          email={detailRow.email}
          close={() => setDetails(null)}
          onCloseAutoFocus={(event) => {
            const target = memberActionFocusTarget(details.trigger, ...filterIds)
            if (!target) return
            event.preventDefault()
            target.focus()
          }}
        />
      )}
    </>
  )
}

function AccessDate({ value, stackTime = false }: { value: string; stackTime?: boolean }) {
  const formatted = formatDateTime(value)
  const separator = formatted.indexOf(" ")
  return (
    <time dateTime={value} className={cn("truncate tabular-nums", stackTime && "leading-4")} title={formatted}>
      {stackTime && separator >= 0 ? (
        <>{formatted.slice(0, separator)}<br />{formatted.slice(separator + 1)}</>
      ) : formatted}
    </time>
  )
}

function ProjectMemberDetails({
  projectName,
  member,
  name,
  email,
  close,
  onCloseAutoFocus,
}: {
  projectName: string
  member: ProjectMember
  name: string
  email?: string
  close: () => void
  onCloseAutoFocus: (event: Event) => void
}) {
  const { t } = useTranslation()
  return (
    <Dialog open onOpenChange={(open) => { if (!open) close() }}>
      <DialogContent onCloseAutoFocus={onCloseAutoFocus} aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{t("organizations.members.details")}</DialogTitle>
        </DialogHeader>
        <dl className="grid gap-4 px-6 text-sm [overflow-wrap:anywhere] [&_dt]:text-xs [&_dt]:text-muted-foreground">
          <div>
            <dt>{t("projects.members.account")}</dt>
            <dd>{name}</dd>
            {email && email !== name && <dd>{email}</dd>}
          </div>
          <div>
            <dt>{t("projects.fallbackProject")}</dt>
            <dd>{projectName}</dd>
          </div>
          <div>
            <dt>{t("projects.members.role")}</dt>
            <dd>{t(`projects.members.roles.${member.role}`)}</dd>
          </div>
          <div>
            <dt>{t("projects.members.addedAt")}</dt>
            <dd><AccessDate value={member.created_at} /></dd>
          </div>
          <div>
            <dt>{t("common.labels.updatedAt")}</dt>
            <dd><AccessDate value={member.updated_at} /></dd>
          </div>
        </dl>
        <DialogFooter className="justify-end pt-6">
          <Button type="button" variant="outline" onClick={close}>{t("common.a11y.close")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
