import { useState, type FormEvent } from "react"
import { KeyRound, LogOut, Pencil, UserRoundMinus, type LucideIcon } from "lucide-react"
import { useNavigate } from "react-router-dom"
import { useTranslation } from "react-i18next"
import {
  Badge,
  Button,
  cn,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Label,
  useToast,
} from "@sb0rka/ui"
import { useConfirmDialog } from "@/components/confirm-dialog-provider"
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
import { OrganizationTable } from "./organization-table"
import { projectsAvailableToGrant, projectsWithAssignableRoles } from "./project-access-eligibility"
import { organizationsRoute } from "./routes"
import { useMemberTableLayout } from "./use-member-table-layout"
import { isOrganizationUnavailable, useOrganizationWrite } from "./use-organization-write"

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
  const { containerRef, tier, isList, showMetadataColumns, showActionLabels, spacious } = useMemberTableLayout("members")
  const metaText = spacious ? "text-sm" : "text-xs"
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
  const hasActions = rows.some(({ removable, grantable }) => removable || grantable)

  async function remove(member: OrganizationMember, trigger: HTMLButtonElement, mobile = false) {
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
        : mobile ? "organizations.members.removeFromOrganization" : "organizations.members.remove"),
      confirmVariant: "destructive",
      returnFocusTo: mobile ? focusTarget : trigger,
    })
    if (!confirmed) return
    const result = await run(() => removeMember.mutateAsync(member.user_id))
    if (!result.ok) return
    showSuccess(t(isSelf ? "organizations.members.left" : "organizations.members.removed"))
    if (isSelf) navigate(organizationsRoute, { replace: true })
    else if (mobile) focusMemberFilterAfterRemoval(trigger, roleFilterId)
  }

  async function saveRole(member: OrganizationMember, role: AssignableOrganizationRole) {
    if (!canChangeRole(actorRole, member, userId)) return
    const result = await run(() => changeRole.mutateAsync({ userId: member.user_id, role }))
    if (!result.ok) return
    setRowDialog(null)
    showSuccess(t("organizations.members.roleChanged"))
  }

  return (
    <>
      <OrganizationTable
        label={t("organizations.tabs.members")}
        grouped
        containerRef={containerRef}
        layoutTier={tier}
        spacious={spacious}
        mobileList={isList ? (
          <ul aria-label={t("organizations.tabs.members")} className="divide-y divide-border border-t border-border">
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
                      select: (trigger: HTMLButtonElement) => void remove(member, trigger, true),
                    }] : []),
                  ]}
                />
              )
            })}
          </ul>
        ) : undefined}
        filter={
          <div className="flex flex-wrap items-center gap-3">
            <div className={cn("min-w-0", isList ? "w-full" : "w-60")}>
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
        }
        headings={
          <>
            <th scope="col">{t("organizations.members.account")}</th>
            <th scope="col" className={showMetadataColumns ? "w-[1%] whitespace-nowrap" : "w-40"}>
              {t("organizations.members.role")}
            </th>
            {showMetadataColumns && (
              <th scope="col" className={cn("w-[1%] whitespace-nowrap", metaText)}>
                {t("organizations.members.type")}
              </th>
            )}
            {showMetadataColumns && (
              <th scope="col" className={cn("w-[1%] whitespace-nowrap", metaText)}>
                {t("organizations.members.joined")}
              </th>
            )}
            {hasActions && (
              <th scope="col" className={showActionLabels ? "w-[1%] whitespace-nowrap" : "w-28"}>
                <span className="sr-only">{t("organizations.members.actions")}</span>
              </th>
            )}
          </>
        }
        emptyMessage={
          visibleMembers.length === 0
            ? t(members.length ? "organizations.noResults" : "organizations.members.empty")
            : undefined
        }
      >
        <tbody>
          {!isList && rows.map(({ member, editable, removable, grantable }) => {
            const name = memberName(member)
            const email = member.email
            const isSelf = member.user_id === userId
            const kind = member.username
              ? t("organizations.members.types.user")
              : t("common.notAvailable")
            const role = t("organizations.roles." + member.role)
            const joined = formatDateTime(member.created_at)
            const removeLabel = t(isSelf ? "organizations.members.leave" : "organizations.members.remove")
            return (
              <tr key={member.user_id}>
                <td className={cn(!showMetadataColumns && "overflow-hidden")}>
                  <div className={cn("flex flex-wrap items-center gap-1.5", showMetadataColumns && "max-w-xs")}>
                    <span
                      className={name === email ? "min-w-0 truncate" : "min-w-0 [overflow-wrap:anywhere]"}
                      title={name === email ? email : undefined}
                    >
                      {name}
                    </span>
                    {isSelf && (
                      <span className="text-xs text-muted-foreground">{t("organizations.access.you")}</span>
                    )}
                  </div>
                  {email && email !== name && (
                    <p className={cn("truncate text-xs text-muted-foreground", showMetadataColumns && "max-w-xs")} title={email}>{email}</p>
                  )}
                  {!showMetadataColumns && (
                    <p className="mt-0.5 truncate text-xs text-muted-foreground">
                      {kind}
                      <span aria-hidden> · </span>
                      <time dateTime={member.created_at} className="tabular-nums">{joined}</time>
                    </p>
                  )}
                </td>
                <td className={cn(showMetadataColumns && "whitespace-nowrap")}>
                  <div className="flex w-max max-w-full items-center gap-x-1">
                    <Badge className="shrink-0 whitespace-nowrap">
                      {role}
                    </Badge>
                    {editable && (
                      <MemberRowAction
                        icon={Pencil}
                        label={t("organizations.members.changeRole")}
                        accessibleLabel={t("organizations.members.changeRoleTitle", { name })}
                        disabled={isWriting}
                        showLabel={showActionLabels}
                        onClick={(trigger) => setRowDialog({ kind: "edit", userId: member.user_id, trigger })}
                      />
                    )}
                  </div>
                </td>
                {showMetadataColumns && (
                  <td className={cn("whitespace-nowrap text-muted-foreground", metaText)}>{kind}</td>
                )}
                {showMetadataColumns && (
                  <td className={cn("whitespace-nowrap tabular-nums text-muted-foreground", metaText)}>
                    <time dateTime={member.created_at}>{joined}</time>
                  </td>
                )}
                {hasActions && (
                  <td>
                    <div className="flex items-center justify-end gap-1">
                      {grantable && (
                        <MemberRowAction
                          icon={KeyRound}
                          label={t("organizations.projectAccess.grantShort")}
                          accessibleLabel={t("organizations.projectAccess.grantFor", { name })}
                          disabled={isWriting}
                          showLabel={showActionLabels}
                          onClick={(trigger) => setRowDialog({ kind: "grant", userId: member.user_id, trigger })}
                        />
                      )}
                      {removable && (
                        <MemberRowAction
                          icon={isSelf ? LogOut : UserRoundMinus}
                          label={removeLabel}
                          accessibleLabel={isSelf ? removeLabel : t("organizations.members.removeFor", { name })}
                          disabled={isWriting}
                          showLabel={showActionLabels}
                          destructive
                          onClick={(trigger) => void remove(member, trigger)}
                        />
                      )}
                    </div>
                  </td>
                )}
              </tr>
            )
          })}
        </tbody>
      </OrganizationTable>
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

function MemberRowAction({
  icon: Icon,
  label,
  accessibleLabel,
  disabled,
  destructive,
  showLabel,
  onClick,
}: {
  icon: LucideIcon
  label: string
  accessibleLabel: string
  disabled: boolean
  destructive?: boolean
  showLabel: boolean
  onClick: (trigger: HTMLButtonElement) => void
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className={cn(
        showLabel ? "h-8 w-auto shrink-0 whitespace-nowrap px-2" : "size-9 shrink-0 p-0",
        destructive && "text-muted-foreground hover:bg-destructive/10 hover:text-destructive focus-visible:text-destructive",
      )}
      aria-label={accessibleLabel}
      title={showLabel ? undefined : label}
      disabled={disabled}
      onClick={(event) => onClick(event.currentTarget)}
    >
      {showLabel ? label : <Icon className="size-4" aria-hidden />}
    </Button>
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
