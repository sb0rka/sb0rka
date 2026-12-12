import { useRef, useState, type FormEvent } from "react"
import { Ellipsis } from "lucide-react"
import { useNavigate } from "react-router-dom"
import { useTranslation } from "react-i18next"
import {
  Badge,
  Button,
  Card,
  CardContent,
  cn,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Label,
  useToast,
} from "@sb0rka/ui"
import { useConfirmDialog } from "@/components/confirm-dialog-provider"
import { SlideIn } from "@/components/motion/page-entrance"
import { useProjectRosters, useProjects } from "@/features/projects/hooks"
import { formatDateTime } from "@/lib/format-date"
import {
  organizationRoles,
  type AssignableOrganizationRole,
  type OrganizationMember,
  type OrganizationRole,
} from "./api"
import {
  OptionMenu,
  OrganizationLoadError,
  OrganizationRoleMenu,
  OrganizationStatus,
} from "./components"
import { GrantProjectAccessDialog } from "./grant-project-access-dialog"
import {
  useChangeOrganizationRole,
  useOrganizationMembers,
  useRemoveOrganizationMember,
} from "./hooks"
import { focusMemberFilterAfterRemoval, memberActionFocusTarget } from "./member-action-focus"
import { MobileMemberRow } from "./mobile-member-row"
import { projectsAvailableToGrant, projectsWithAssignableRoles } from "./project-access-eligibility"
import { organizationsRoute } from "./routes"
import { isOrganizationUnavailable, useOrganizationWrite } from "./use-organization-write"

// User reserved at 240px (grows with 1fr). <1200: Role/Type(/Date) hug content. ≥1200: other data cols share. "…" fixed.
const MEMBERS_TABLE_GRID_CLASS = cn(
  "grid w-full min-w-0 items-stretch",
  "grid-cols-[minmax(240px,1fr)_max-content_max-content]",
  "min-[900px]:grid-cols-[minmax(240px,1fr)_max-content_max-content_max-content]",
  "min-[1200px]:grid-cols-[minmax(240px,1fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)]",
)
const MEMBERS_TABLE_GRID_WITH_ACTIONS_CLASS = cn(
  "grid w-full min-w-0 items-stretch",
  "grid-cols-[minmax(240px,1fr)_max-content_max-content_2.75rem]",
  "min-[900px]:grid-cols-[minmax(240px,1fr)_max-content_max-content_max-content_2.75rem]",
  "min-[1200px]:grid-cols-[minmax(240px,1fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_2.75rem]",
)

const memberName = (member: OrganizationMember) =>
  member.username || member.email || member.user_id
const roleFilterId = "organization-members-role-filter"

function restoreActionFocus(event: Event, trigger: HTMLButtonElement) {
  const target = memberActionFocusTarget(trigger, roleFilterId)
  if (target) {
    event.preventDefault()
    target.focus()
  }
}

function canChangeRole(
  actor: OrganizationRole | undefined,
  target: OrganizationMember,
  userId: string,
) {
  if (target.user_id === userId || target.role === "owner") return false
  return actor === "owner" || (actor === "admin" && target.role === "member")
}

export function OrganizationMembers({ id, userId }: { id: string; userId: string }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const confirm = useConfirmDialog()
  const { showSuccess } = useToast()
  const membersQuery = useOrganizationMembers(id)
  const changeRole = useChangeOrganizationRole(id)
  const removeMember = useRemoveOrganizationMember(id)
  const { run, isWriting, verificationDialog } = useOrganizationWrite()
  const [roleFilter, setRoleFilter] = useState("")
  const [rowDialog, setRowDialog] = useState<{
    kind: "details" | "edit" | "grant"
    userId: string
    trigger: HTMLButtonElement
  } | null>(null)
  const projectList = useProjects()
  const projects = projectList.data?.projects.filter((project) => project.owner_subject_id === id) ?? []
  const rosters = useProjectRosters(projects.map((project) => project.public_id))

  if (membersQuery.isPending) return <OrganizationStatus loading />
  if (membersQuery.isError) {
    return (
      <OrganizationLoadError
        retry={() => void membersQuery.refetch()}
        unavailable={isOrganizationUnavailable(membersQuery.error)}
      />
    )
  }

  const members = membersQuery.data.members
  const actorRole = members.find((member) => member.user_id === userId)?.role
  const ownerCount = members.filter((member) => member.role === "owner").length
  const roleCounts: Record<"" | OrganizationRole, number> = {
    "": members.length,
    owner: ownerCount,
    admin: members.filter((member) => member.role === "admin").length,
    member: members.filter((member) => member.role === "member").length,
  }
  const visibleMembers = roleFilter
    ? members.filter((member) => member.role === roleFilter)
    : members
  const manageableProjects = projectsWithAssignableRoles(projects, rosters, userId)
  const failedRosters = rosters.filter((roster) => roster.isError)
  const projectAccessError = projectList.isError || failedRosters.length > 0
  const dialogMember = members.find((member) => member.user_id === rowDialog?.userId)

  function retryProjectAccess() {
    if (projectList.isError) void projectList.refetch()
    for (const roster of failedRosters) void roster.refetch()
  }

  function canRemove(member: OrganizationMember) {
    if (member.role === "owner") return actorRole === "owner" && ownerCount > 1
    return actorRole === "owner" || actorRole === "admin"
  }
  const rows = visibleMembers.map((member) => ({
    member,
    editable: canChangeRole(actorRole, member, userId),
    removable: canRemove(member),
    grantable: projectsAvailableToGrant(manageableProjects, member.user_id, userId).length > 0,
  }))
  const hasActions = rows.some(({ editable, removable, grantable }) => editable || removable || grantable)
  const gridClass = hasActions ? MEMBERS_TABLE_GRID_WITH_ACTIONS_CLASS : MEMBERS_TABLE_GRID_CLASS
  const emptyMessage = visibleMembers.length === 0
    ? t(members.length ? "organizations.noResults" : "organizations.members.empty")
    : undefined

  async function remove(member: OrganizationMember, trigger: HTMLButtonElement) {
    const isSelf = member.user_id === userId
    const focusTarget = () => memberActionFocusTarget(trigger, roleFilterId)
    const confirmed = await confirm({
      title: isSelf
        ? t("organizations.members.leaveTitle")
        : t("organizations.members.removeTitle", { name: memberName(member) }),
      description: t(
        isSelf
          ? "organizations.members.leaveDescription"
          : "organizations.members.removeDescription",
      ),
      confirmText: t(isSelf
        ? "organizations.members.leave"
        : "organizations.members.removeFromOrganization"),
      confirmVariant: "destructive",
      returnFocusTo: focusTarget,
    })
    if (!confirmed) return
    const result = await run(() => removeMember.mutateAsync(member.user_id))
    if (!result.ok) return
    showSuccess(t(isSelf ? "organizations.members.left" : "organizations.members.removed"))
    if (isSelf) navigate(organizationsRoute, { replace: true })
    else focusMemberFilterAfterRemoval(trigger, roleFilterId)
  }

  async function saveRole(member: OrganizationMember, role: AssignableOrganizationRole) {
    if (!canChangeRole(actorRole, member, userId)) return
    const result = await run(() => changeRole.mutateAsync({ userId: member.user_id, role }))
    if (!result.ok) return
    setRowDialog(null)
    showSuccess(t("organizations.members.roleChanged"))
  }

  function memberActions(
    member: OrganizationMember,
    editable: boolean,
    grantable: boolean,
    removable: boolean,
  ): MemberMenuAction[] {
    const isSelf = member.user_id === userId
    return [
      ...(editable ? [{
        label: t("organizations.members.changeRole"),
        disabled: isWriting,
        select: (trigger: HTMLButtonElement) => setRowDialog({ kind: "edit", userId: member.user_id, trigger }),
      }] : []),
      ...(grantable ? [{
        label: t("organizations.projectAccess.grant"),
        disabled: isWriting,
        select: (trigger: HTMLButtonElement) => setRowDialog({ kind: "grant", userId: member.user_id, trigger }),
      }] : []),
      ...(removable ? [{
        label: t(isSelf ? "organizations.members.leave" : "organizations.members.removeFromOrganization"),
        disabled: isWriting,
        destructive: true,
        select: (trigger: HTMLButtonElement) => void remove(member, trigger),
      }] : []),
    ]
  }

  return (
    <>
      <SlideIn className="w-full min-w-0">
        <Card className="w-full min-w-0 overflow-hidden max-md:rounded-none max-md:border-0 max-md:bg-transparent max-md:shadow-none">
          <CardContent className="flex w-full min-w-0 flex-col p-0">
            <div className="flex shrink-0 flex-col gap-2 pb-3 md:px-4 md:pb-3 md:pt-4">
              <div className="flex flex-wrap items-center gap-3">
                <div className="hidden md:contents">
                  <MemberRoleFilter
                    value={roleFilter}
                    counts={roleCounts}
                    onChange={setRoleFilter}
                  />
                </div>
                <div className="w-full min-w-0 md:hidden">
                  <OptionMenu
                    id={roleFilterId}
                    label={t("organizations.members.role")}
                    value={roleFilter}
                    onChange={setRoleFilter}
                    options={[
                      { value: "", label: t("organizations.members.allRoles") },
                      ...organizationRoles.map((role) => ({
                        value: role,
                        label: t("organizations.roles." + role),
                      })),
                    ]}
                  />
                </div>
                {projectAccessError && (
                  <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground" role="status">
                    {t("organizations.projectAccess.loadError")}
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={(projectList.isError && projectList.isFetching) || failedRosters.some((roster) => roster.isFetching)}
                      onClick={retryProjectAccess}
                    >
                      {t("organizations.retry")}
                    </Button>
                  </div>
                )}
              </div>
            </div>

            <div className="w-full min-w-0 md:px-4 md:pb-4">
              <div className="w-full min-w-0 md:hidden">
                {emptyMessage ? (
                  <p className="py-8 text-sm text-muted-foreground">{emptyMessage}</p>
                ) : (
                  <ul aria-label={t("organizations.tabs.members")} className="w-full divide-y divide-border border-t border-border">
                    {rows.map(({ member, editable, removable, grantable }) => {
                      const name = memberName(member)
                      const isSelf = member.user_id === userId
                      return (
                        <MobileMemberRow
                          key={member.user_id}
                          name={name}
                          email={member.email}
                          selfLabel={isSelf ? t("organizations.access.you") : undefined}
                          role={<Badge className="shrink-0 whitespace-nowrap">{t("organizations.roles." + member.role)}</Badge>}
                          actionLabel={t("organizations.members.actionsFor", { name })}
                          actions={[
                            {
                              label: t("organizations.members.details"),
                              select: (trigger) => setRowDialog({ kind: "details", userId: member.user_id, trigger }),
                            },
                            ...memberActions(member, editable, grantable, removable),
                          ]}
                        />
                      )
                    })}
                  </ul>
                )}
              </div>

              <div
                className="hidden min-w-0 md:block"
                role="table"
                aria-label={t("organizations.tabs.members")}
              >
                {emptyMessage ? (
                  <p className="px-3 py-8 text-sm text-muted-foreground">{emptyMessage}</p>
                ) : (
                  <div className={gridClass} role="rowgroup">
                    <div role="row" className="contents">
                      <div
                        role="columnheader"
                        className="flex h-10 items-center border-b border-border bg-card px-3 text-left text-sm font-medium text-muted-foreground"
                      >
                        {t("organizations.members.account")}
                      </div>
                      <div
                        role="columnheader"
                        className="flex h-10 items-center border-b border-border bg-card px-3 text-left text-sm font-medium text-muted-foreground"
                      >
                        {t("organizations.members.role")}
                      </div>
                      <div
                        role="columnheader"
                        className="flex h-10 items-center whitespace-nowrap border-b border-border bg-card px-3 text-left text-sm font-medium text-muted-foreground"
                      >
                        {t("organizations.members.type")}
                      </div>
                      <div
                        role="columnheader"
                        className="hidden h-10 items-center whitespace-nowrap border-b border-border bg-card px-3 text-left text-sm font-medium text-muted-foreground min-[900px]:flex"
                      >
                        {t("organizations.members.joined")}
                      </div>
                      {hasActions && (
                        <div
                          role="columnheader"
                          className="flex h-10 items-center justify-end border-b border-border bg-card px-3"
                        >
                          <span className="sr-only">{t("organizations.members.actions")}</span>
                        </div>
                      )}
                    </div>
                    {rows.map(({ member, editable, removable, grantable }, index) => {
                      const name = memberName(member)
                      const email = member.email
                      const isSelf = member.user_id === userId
                      const kind = member.username
                        ? t("organizations.members.types.user")
                        : t("common.notAvailable")
                      const role = t("organizations.roles." + member.role)
                      const joined = formatDateTime(member.created_at)
                      const actions = memberActions(member, editable, grantable, removable)
                      const isLastRow = index === rows.length - 1
                      const cellBorder = !isLastRow && "border-b border-border"
                      return (
                        <div key={member.user_id} role="row" className="group contents">
                          <div
                            role="cell"
                            className={cn(
                              "flex min-w-0 flex-col justify-center px-3 py-2 group-hover:bg-muted/50",
                              cellBorder,
                            )}
                          >
                            <div className="flex min-w-0 items-baseline gap-1.5">
                              <span
                                className="min-w-0 truncate text-sm font-medium text-foreground"
                                title={name}
                              >
                                {name}
                              </span>
                              {isSelf && (
                                <span className="shrink-0 text-xs text-muted-foreground">
                                  {t("organizations.access.you")}
                                </span>
                              )}
                            </div>
                            {email && email !== name && (
                              <p
                                className="truncate text-xs text-muted-foreground"
                                title={email}
                              >
                                {email}
                              </p>
                            )}
                          </div>
                          <div
                            role="cell"
                            className={cn(
                              "flex min-w-0 items-center overflow-hidden px-3 py-2 group-hover:bg-muted/50",
                              cellBorder,
                            )}
                          >
                            <Badge className="max-w-full truncate">{role}</Badge>
                          </div>
                          <div
                            role="cell"
                            className={cn(
                              "flex min-w-0 items-center overflow-hidden px-3 py-2 text-sm text-foreground group-hover:bg-muted/50",
                              cellBorder,
                            )}
                          >
                            <span className="truncate">{kind}</span>
                          </div>
                          <div
                            role="cell"
                            className={cn(
                              "hidden min-w-0 items-center overflow-hidden px-3 py-2 text-sm tabular-nums text-foreground group-hover:bg-muted/50 min-[900px]:flex",
                              cellBorder,
                            )}
                          >
                            <time dateTime={member.created_at} className="truncate" title={joined}>
                              {joined}
                            </time>
                          </div>
                          {hasActions && (
                            <div
                              role="cell"
                              className={cn(
                                "flex items-center justify-end px-1 py-2 group-hover:bg-muted/50",
                                cellBorder,
                              )}
                            >
                              {actions.length > 0 && (
                                <MemberRowActionMenu
                                  label={t("organizations.members.actionsFor", { name })}
                                  actions={actions}
                                />
                              )}
                            </div>
                          )}
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            </div>
          </CardContent>
        </Card>
      </SlideIn>
      {rowDialog?.kind === "details" && dialogMember && (
        <MemberDetailsDialog
          member={dialogMember}
          close={() => setRowDialog(null)}
          onCloseAutoFocus={(event) => restoreActionFocus(event, rowDialog.trigger)}
        />
      )}
      {rowDialog?.kind === "edit" && dialogMember && canChangeRole(actorRole, dialogMember, userId) && (
        <EditRoleDialog
          key={dialogMember.user_id}
          member={dialogMember}
          busy={isWriting}
          close={() => setRowDialog(null)}
          save={(role) => void saveRole(dialogMember, role)}
          onCloseAutoFocus={(event) => restoreActionFocus(event, rowDialog.trigger)}
        />
      )}
      {rowDialog?.kind === "grant" && dialogMember && (
        <GrantProjectAccessDialog
          key={dialogMember.user_id}
          recipient={{
            member: dialogMember,
            projects: projectsAvailableToGrant(manageableProjects, dialogMember.user_id, userId),
          }}
          close={() => setRowDialog(null)}
          onCloseAutoFocus={(event) => restoreActionFocus(event, rowDialog.trigger)}
        />
      )}
      {verificationDialog}
    </>
  )
}

function MemberRoleFilter({
  value,
  counts,
  onChange,
}: {
  value: string
  counts: Record<"" | OrganizationRole, number>
  onChange: (value: string) => void
}) {
  const { t } = useTranslation()
  const options: { value: "" | OrganizationRole; label: string }[] = [
    { value: "", label: t("organizations.members.allRoles") },
    ...organizationRoles.map((role) => ({
      value: role,
      label: t("organizations.roles." + role),
    })),
  ]

  return (
    <div role="radiogroup" aria-label={t("organizations.members.role")} className="flex flex-wrap gap-2">
      {options.map((option) => {
        const pressed = value === option.value
        return (
          <div
            key={option.value || "all"}
            role="radio"
            tabIndex={0}
            aria-checked={pressed}
            onClick={() => onChange(option.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault()
                onChange(option.value)
              }
            }}
            className={cn(
              "inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-border px-2.5 py-1 text-xs font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring",
              pressed && "border-foreground/15 bg-secondary text-foreground",
            )}
          >
            {option.label}
            <span className="tabular-nums text-muted-foreground">{counts[option.value]}</span>
          </div>
        )
      })}
    </div>
  )
}

function MemberDetailsDialog({
  member,
  close,
  onCloseAutoFocus,
}: {
  member: OrganizationMember
  close: () => void
  onCloseAutoFocus: (event: Event) => void
}) {
  const { t } = useTranslation()
  const name = memberName(member)
  return (
    <Dialog open onOpenChange={(open) => { if (!open) close() }}>
      <DialogContent onCloseAutoFocus={onCloseAutoFocus} aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{t("organizations.members.details")}</DialogTitle>
        </DialogHeader>
        <dl className="grid gap-4 px-6 text-sm [&_dt]:text-xs [&_dt]:text-muted-foreground">
          <div className="[overflow-wrap:anywhere]">
            <dt>{t("organizations.members.account")}</dt>
            <dd>{name}</dd>
            {member.email && member.email !== name && <dd>{member.email}</dd>}
          </div>
          <div>
            <dt>{t("organizations.members.type")}</dt>
            <dd>{t(member.username ? "organizations.members.types.user" : "common.notAvailable")}</dd>
          </div>
          <div>
            <dt>{t("organizations.members.joined")}</dt>
            <dd><time dateTime={member.created_at} className="tabular-nums">{formatDateTime(member.created_at)}</time></dd>
          </div>
        </dl>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={close}>{t("common.a11y.close")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

interface MemberMenuAction {
  label: string
  disabled?: boolean
  destructive?: boolean
  select: (trigger: HTMLButtonElement) => void
}

function MemberRowActionMenu({
  label,
  actions,
}: {
  label: string
  actions: MemberMenuAction[]
}) {
  const trigger = useRef<HTMLButtonElement>(null)
  const selection = useRef<MemberMenuAction | null>(null)
  const regularActions = actions.filter((action) => !action.destructive)
  const destructiveActions = actions.filter((action) => action.destructive)

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          ref={trigger}
          type="button"
          variant="ghost"
          size="icon"
          className="size-8 text-muted-foreground hover:text-foreground active:!transform-none"
          aria-label={label}
          disabled={actions.every((action) => action.disabled)}
        >
          <Ellipsis className="size-4" aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="!animate-none [&_[role]:active]:!transform-none"
        onCloseAutoFocus={(event) => {
          const action = selection.current
          selection.current = null
          if (!action || !trigger.current) return
          // Hand focus to the dialog after the menu releases it.
          event.preventDefault()
          action.select(trigger.current)
        }}
      >
        {regularActions.map((action) => (
          <DropdownMenuItem
            key={action.label}
            disabled={action.disabled}
            onSelect={() => { selection.current = action }}
          >
            {action.label}
          </DropdownMenuItem>
        ))}
        {regularActions.length > 0 && destructiveActions.length > 0 && (
          <DropdownMenuSeparator style={{ backgroundColor: "var(--border)" }} />
        )}
        {destructiveActions.map((action) => (
          <DropdownMenuItem
            key={action.label}
            className="text-destructive focus:text-destructive"
            disabled={action.disabled}
            onSelect={() => { selection.current = action }}
          >
            {action.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function EditRoleDialog({
  member,
  busy,
  close,
  save,
  onCloseAutoFocus,
}: {
  member: OrganizationMember
  busy: boolean
  close: () => void
  save: (role: AssignableOrganizationRole) => void
  onCloseAutoFocus: (event: Event) => void
}) {
  const { t } = useTranslation()
  const [role, setRole] = useState<AssignableOrganizationRole | "">(
    member.role === "owner" ? "" : member.role,
  )
  const canSubmit = (role === "admin" || role === "member") && role !== member.role && !busy

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (canSubmit) save(role)
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) close()
      }}
    >
      <DialogContent onCloseAutoFocus={onCloseAutoFocus}>
        <DialogHeader>
          <DialogTitle>
            {t("organizations.members.changeRoleTitle", { name: memberName(member) })}
          </DialogTitle>
          <DialogDescription>
            {t("organizations.members.changeRoleDescription")}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div className="flex flex-col gap-1.5 px-6">
            <Label htmlFor="organization-member-role">{t("organizations.members.role")}</Label>
            <OrganizationRoleMenu
              id="organization-member-role"
              value={role}
              onChange={setRole}
              disabled={busy}
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={close}>
              {t("common.actions.cancel")}
            </Button>
            <Button type="submit" disabled={!canSubmit} aria-busy={busy}>
              {t(busy ? "common.saving" : "common.actions.saveChanges")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
