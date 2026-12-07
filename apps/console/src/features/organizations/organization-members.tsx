import { useState, type FormEvent } from "react"
import { useNavigate } from "react-router-dom"
import { useTranslation } from "react-i18next"
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DropdownMenuItem,
  Label,
  useToast,
} from "@sb0rka/ui"
import { useConfirmDialog } from "@/components/confirm-dialog-provider"
import { useProjectRosters, useProjects } from "@/features/projects/hooks"
import { projectRolesActorCanAssign } from "@/features/projects/project-member-roles"
import { formatDateTime } from "@/lib/format-date"
import {
  organizationRoles,
  type AssignableOrganizationRole,
  type OrganizationMember,
  type OrganizationRole,
} from "./api"
import {
  OptionMenu,
  OrganizationActionMenu,
  OrganizationLoadError,
  OrganizationRoleMenu,
  OrganizationStatus,
} from "./components"
import { GrantProjectAccessDialog, type GrantableProject } from "./grant-project-access-dialog"
import {
  useChangeOrganizationRole,
  useOrganizationMembers,
  useRemoveOrganizationMember,
} from "./hooks"
import { OrganizationTable } from "./organization-table"
import { organizationsRoute } from "./routes"
import { isOrganizationUnavailable, useOrganizationWrite } from "./use-organization-write"

const memberName = (member: OrganizationMember) =>
  member.username || member.email || member.user_id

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
  const [editingUserId, setEditingUserId] = useState<string | null>(null)
  const [grantingUserId, setGrantingUserId] = useState<string | null>(null)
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
  const manageableProjects = projects.flatMap((project, index) => {
    const roster = rosters[index]
    if (!roster.isSuccess) return []
    const projectMembers = roster.data.members
    const roles = projectRolesActorCanAssign(projectMembers.find((member) => member.subject_id === userId)?.role)
    if (roles.length === 0) return []
    return [{
      id: project.public_id,
      name: project.name,
      roles,
      memberIds: new Set(projectMembers.map((member) => member.subject_id)),
    }]
  })
  const failedRosters = rosters.filter((roster) => roster.isError)
  const projectAccessError = projectList.isError || failedRosters.length > 0
  const grantingMember = members.find((member) => member.user_id === grantingUserId)
  const grantableProjects: GrantableProject[] = grantingMember
    ? manageableProjects.filter((project) => !project.memberIds.has(grantingMember.user_id))
    : []

  function canGrantProjectAccess(member: OrganizationMember) {
    return member.user_id !== userId && manageableProjects.some((project) => !project.memberIds.has(member.user_id))
  }

  function retryProjectAccess() {
    if (projectList.isError) void projectList.refetch()
    for (const roster of failedRosters) void roster.refetch()
  }

  function canRemove(member: OrganizationMember) {
    if (member.role === "owner") return actorRole === "owner" && ownerCount > 1
    return actorRole === "owner" || actorRole === "admin"
  }
  const hasActions = visibleMembers.some((member) => canRemove(member) || canGrantProjectAccess(member))
  const editingMember = members.find((member) => member.user_id === editingUserId)

  async function remove(member: OrganizationMember) {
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
    setEditingUserId(null)
    showSuccess(t("organizations.members.roleChanged"))
  }

  return (
    <>
      <OrganizationTable
        label={t("organizations.tabs.members")}
        filter={
          <div className="flex flex-wrap items-center gap-3">
            <OptionMenu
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
            <th scope="col" className="hidden w-1/5 text-center md:table-cell">
              {t("organizations.members.role")}
            </th>
            <th scope="col" className="hidden w-1/5 text-center md:table-cell">
              {t("organizations.members.type")}
            </th>
            <th scope="col" className="hidden w-1/5 text-center md:table-cell">
              {t("organizations.members.joined")}
            </th>
            {hasActions && (
              <th scope="col" className="w-16">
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
        {visibleMembers.map((member) => {
          const name = memberName(member)
          const isSelf = member.user_id === userId
          const kind = member.username
            ? t("organizations.members.types.user")
            : t("common.notAvailable")
          const role = t("organizations.roles." + member.role)
          const joined = formatDateTime(member.created_at)
          const removable = canRemove(member)
          const grantable = canGrantProjectAccess(member)
          return (
            <tr key={member.user_id}>
              <td>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="min-w-0 break-all font-medium">{name}</span>
                  {isSelf && (
                    <Badge variant="inactive">{t("organizations.members.you")}</Badge>
                  )}
                </div>
                {member.email && member.email !== name && (
                  <p className="break-all text-xs text-muted-foreground">
                    {member.email}
                  </p>
                )}
                <p className="text-muted-foreground md:hidden">
                  {role} · {kind} · {joined}
                </p>
              </td>
              <td className="hidden text-center md:table-cell">{role}</td>
              <td className="hidden text-center md:table-cell">{kind}</td>
              <td className="hidden text-center md:table-cell">{joined}</td>
              {hasActions && (
                <td className="text-right">
                  {(removable || grantable) && (
                    <OrganizationActionMenu
                      label={t("organizations.members.actionsFor", { name })}
                      disabled={isWriting}
                    >
                      {grantable && (
                        <DropdownMenuItem onSelect={() => setGrantingUserId(member.user_id)}>
                          {t("organizations.projectAccess.grant")}
                        </DropdownMenuItem>
                      )}
                      {removable && canChangeRole(actorRole, member, userId) && (
                        <DropdownMenuItem onSelect={() => setEditingUserId(member.user_id)}>
                          {t("organizations.members.changeRole")}
                        </DropdownMenuItem>
                      )}
                      {removable && (
                        <DropdownMenuItem
                          className="text-destructive focus:text-destructive"
                          onSelect={() => void remove(member)}
                        >
                          {t(isSelf ? "organizations.members.leave" : "organizations.members.remove")}
                        </DropdownMenuItem>
                      )}
                    </OrganizationActionMenu>
                  )}
                </td>
              )}
            </tr>
          )
        })}
      </OrganizationTable>
      {editingMember && canChangeRole(actorRole, editingMember, userId) && (
        <EditRoleDialog
          key={editingMember.user_id}
          member={editingMember}
          busy={isWriting}
          close={() => setEditingUserId(null)}
          save={(role) => void saveRole(editingMember, role)}
        />
      )}
      {grantingMember && (
        <GrantProjectAccessDialog
          key={grantingMember.user_id}
          subjectId={grantingMember.user_id}
          memberName={memberName(grantingMember)}
          projects={grantableProjects}
          close={() => setGrantingUserId(null)}
        />
      )}
      {verificationDialog}
    </>
  )
}

function EditRoleDialog({
  member,
  busy,
  close,
  save,
}: {
  member: OrganizationMember
  busy: boolean
  close: () => void
  save: (role: AssignableOrganizationRole) => void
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
      <DialogContent>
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
