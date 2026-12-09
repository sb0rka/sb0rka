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
import { OrganizationTable } from "./organization-table"
import { projectsAvailableToGrant, projectsWithAssignableRoles } from "./project-access-eligibility"
import { organizationsRoute } from "./routes"
import { isOrganizationUnavailable, useOrganizationWrite } from "./use-organization-write"

const memberName = (member: OrganizationMember) =>
  member.username || member.email || member.user_id
const roleFilterId = "organization-members-role-filter"

function restoreActionFocus(event: Event, trigger: HTMLButtonElement) {
  const target = trigger.isConnected && !trigger.disabled
    ? trigger
    : document.getElementById(roleFilterId)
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
    kind: "edit" | "grant"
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
    removable: canRemove(member),
    grantable: projectsAvailableToGrant(manageableProjects, member.user_id, userId).length > 0,
  }))
  const hasActions = rows.some(({ removable, grantable }) => removable || grantable)

  async function remove(member: OrganizationMember, trigger: HTMLButtonElement) {
    const isSelf = member.user_id === userId
    const confirmed = await confirm({
      title: isSelf
        ? t("organizations.members.leaveTitle")
        : t("organizations.members.removeTitle", { name: memberName(member) }),
      description: t(
        isSelf
          ? "organizations.members.leaveDescription"
          : "organizations.members.removeDescription",
      ),
      confirmText: t(isSelf ? "organizations.members.leave" : "organizations.members.remove"),
      confirmVariant: "destructive",
      returnFocusTo: trigger,
    })
    if (!confirmed) return
    const result = await run(() => removeMember.mutateAsync(member.user_id))
    if (!result.ok) return
    showSuccess(t(isSelf ? "organizations.members.left" : "organizations.members.removed"))
    if (isSelf) navigate(organizationsRoute, { replace: true })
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
        filter={
          <div className="flex flex-wrap items-center gap-3">
            <div className="w-full min-w-0 sm:w-60">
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
            <th scope="col" className="!px-2 xl:!px-4">{t("organizations.members.account")}</th>
            <th scope="col" className="w-32 !px-2 sm:w-36 xl:w-60 xl:!px-4">
              {t("organizations.members.role")}
            </th>
            <th scope="col" className="hidden w-28 !px-2 text-xs lg:table-cell xl:text-sm">
              {t("organizations.members.type")}
            </th>
            <th scope="col" className="hidden w-28 !px-2 text-xs lg:table-cell xl:w-36 xl:text-sm">
              {t("organizations.members.joined")}
            </th>
            {hasActions && (
              <th scope="col" className="w-11 min-[375px]:w-20 xl:w-[17rem]">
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
          {rows.map(({ member, removable, grantable }) => {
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
                <td className="!px-2 xl:!px-4">
                  <div className="flex flex-wrap items-center gap-1.5">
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
                    <p className="truncate text-xs text-muted-foreground" title={email}>{email}</p>
                  )}
                  <div className="mt-0.5 text-xs text-muted-foreground lg:hidden">
                    <p>{kind}</p>
                    <time dateTime={member.created_at} className="tabular-nums">{joined}</time>
                  </div>
                </td>
                <td className="!px-2 !py-2 xl:!px-4">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <Badge className="max-w-full whitespace-normal [overflow-wrap:anywhere] max-sm:px-1.5">
                      {role}
                    </Badge>
                    {canChangeRole(actorRole, member, userId) && (
                      <MemberRowAction
                        icon={Pencil}
                        label={t("organizations.members.changeRole")}
                        accessibleLabel={t("organizations.members.changeRoleTitle", { name })}
                        disabled={isWriting}
                        onClick={(trigger) => setRowDialog({ kind: "edit", userId: member.user_id, trigger })}
                      />
                    )}
                  </div>
                </td>
                <td className="hidden !px-2 text-xs text-muted-foreground lg:table-cell">{kind}</td>
                <td className="hidden !px-2 text-xs tabular-nums text-muted-foreground lg:table-cell">
                  <time dateTime={member.created_at}>{joined}</time>
                </td>
                {hasActions && (
                  <td className="!px-1 !py-1 xl:!px-2">
                    <div className="flex flex-col items-end justify-end min-[375px]:flex-row xl:gap-1">
                      {grantable && (
                        <MemberRowAction
                          icon={KeyRound}
                          label={t("organizations.projectAccess.grantShort")}
                          accessibleLabel={t("organizations.projectAccess.grantFor", { name })}
                          disabled={isWriting}
                          onClick={(trigger) => setRowDialog({ kind: "grant", userId: member.user_id, trigger })}
                        />
                      )}
                      {removable && (
                        <MemberRowAction
                          icon={isSelf ? LogOut : UserRoundMinus}
                          label={removeLabel}
                          accessibleLabel={isSelf ? removeLabel : t("organizations.members.removeFor", { name })}
                          disabled={isWriting}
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

function MemberRowAction({
  icon: Icon,
  label,
  accessibleLabel,
  disabled,
  destructive,
  onClick,
}: {
  icon: LucideIcon
  label: string
  accessibleLabel: string
  disabled: boolean
  destructive?: boolean
  onClick: (trigger: HTMLButtonElement) => void
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className={cn(
        "size-9 shrink-0 p-0 xl:h-8 xl:w-auto xl:px-2",
        destructive && "text-muted-foreground hover:bg-destructive/10 hover:text-destructive focus-visible:text-destructive",
      )}
      aria-label={accessibleLabel}
      title={label}
      disabled={disabled}
      onClick={(event) => onClick(event.currentTarget)}
    >
      <Icon className="size-4 xl:hidden" aria-hidden />
      <span className="hidden xl:inline">{label}</span>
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
