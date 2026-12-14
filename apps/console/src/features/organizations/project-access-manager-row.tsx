import { useId, useLayoutEffect, useRef, useState, type FormEvent } from "react"
import { useTranslation } from "react-i18next"
import { Button, useToast } from "@sb0rka/ui"
import { useConfirmDialog } from "@/components/confirm-dialog-provider"
import type { AssignableProjectRole, ProjectMember } from "@/features/projects/api"
import {
  useAddProjectMember,
  useProjectMemberActionsPending,
  useRemoveProjectMember,
  useUpdateProjectMemberRole,
} from "@/features/projects/hooks"
import { addProjectMemberErrorKey, projectMemberErrorKey } from "@/features/projects/project-member-error"
import { projectMemberPermissions, projectRolesActorCanAssign } from "@/features/projects/project-member-roles"
import { OptionMenu } from "./components"
import { MemberRowActionMenu } from "./member-row-action-menu"
import type { ProjectAccessRoster } from "./project-access-eligibility"

export interface ProjectAccessEdit {
  projectId: string
  memberId: string
  originalRole: ProjectMember["role"] | null
  role: AssignableProjectRole
}

interface ProjectAccessManagerRowProps extends ProjectAccessRoster {
  actorId?: string
  memberId: string
  memberName: string
  edit: ProjectAccessEdit | null
  editingAnother: boolean
  setEdit: (edit: ProjectAccessEdit | null) => void
  dialogBusy: boolean
  runAction: (action: () => Promise<void>) => Promise<void>
}

export function ProjectAccessManagerRow({
  project,
  roster,
  actorId,
  memberId,
  memberName,
  edit,
  editingAnother,
  setEdit,
  dialogBusy,
  runAction,
}: ProjectAccessManagerRowProps) {
  const { t } = useTranslation()
  const confirm = useConfirmDialog()
  const { showSuccess } = useToast()
  const projectId = project.public_id
  const add = useAddProjectMember(projectId)
  const update = useUpdateProjectMemberRole(projectId)
  const remove = useRemoveProjectMember(projectId)
  const pending = useProjectMemberActionsPending(projectId)
  const [errorMessage, setErrorMessage] = useState("")
  const rowHeading = useRef<HTMLHeadingElement>(null)
  const roleId = useId()
  const grantSubmit = useRef<HTMLButtonElement>(null)
  const members = roster.isSuccess ? roster.data.members : []
  const membership = members.find(({ subject_id }) => subject_id === memberId)
  const currentRole = membership?.role ?? null
  const permissions = membership ? projectMemberPermissions(members, actorId)(membership) : undefined
  const actorRole = members.find(({ subject_id }) => subject_id === actorId)?.role
  const roles = membership ? permissions?.editRoles ?? [] : projectRolesActorCanAssign(actorRole)
  const canRevoke = Boolean(permissions?.canRevoke)
  const disabled = pending || dialogBusy || roster.isFetching
  const actionsDisabled = disabled || editingAnother
  const stale = Boolean(edit && (!roster.isSuccess || edit.originalRole !== currentRole || !roles.includes(edit.role)))
  const roleLabel = t("organizations.projectAccess.projectRole", { project: project.name })
  const adding = edit?.originalRole === null
  const revocableRole = useRef<ProjectMember["role"] | null>(null)

  useLayoutEffect(() => {
    revocableRole.current = canRevoke && !pending && !roster.isFetching ? currentRole : null
    return () => { revocableRole.current = null }
  }, [canRevoke, currentRole, pending, roster.isFetching])

  useLayoutEffect(() => {
    if (adding) (document.getElementById(roleId) ?? grantSubmit.current)?.focus()
  }, [adding, roleId])

  function chooseRole(role: AssignableProjectRole) {
    setErrorMessage("")
    setEdit(role === currentRole ? null : { projectId, memberId, originalRole: currentRole, role })
  }

  function finishEdit() {
    setEdit(null)
    rowHeading.current?.focus()
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!edit || stale || disabled) return
    setErrorMessage("")
    void runAction(async () => {
      try {
        if (adding) {
          await add.mutateAsync({ subjectId: memberId, role: edit.role })
          showSuccess(t("organizations.projectAccess.granted", { name: memberName, project: project.name }))
        } else {
          await update.mutateAsync({ subjectId: memberId, role: edit.role })
          showSuccess(t("projects.members.roleChanged"))
        }
        finishEdit()
      } catch (error) {
        const errorKey = adding ? addProjectMemberErrorKey : projectMemberErrorKey
        setErrorMessage(t(errorKey(error instanceof Error ? error : new Error())))
      }
    })
  }

  function revoke(trigger: HTMLButtonElement) {
    if (!currentRole || !canRevoke || actionsDisabled || edit) return
    setErrorMessage("")
    void runAction(async () => {
      const confirmed = await confirm({
        title: t("projects.members.revokeTitle", { name: memberName }),
        description: t("projects.members.revokeDescription", { project: project.name }),
        confirmText: t("projects.members.revoke"),
        confirmVariant: "destructive",
        returnFocusTo: () => trigger.isConnected && !trigger.disabled ? trigger : rowHeading.current ?? undefined,
      })
      if (!confirmed) return
      if (revocableRole.current !== currentRole) {
        setErrorMessage(t("organizations.projectAccess.accessChanged"))
        return
      }
      try {
        await remove.mutateAsync(memberId)
        showSuccess(t("projects.members.revoked"))
        rowHeading.current?.focus()
      } catch (error) {
        setErrorMessage(t(projectMemberErrorKey(error instanceof Error ? error : new Error())))
      }
    })
  }

  const currentRoleLabel = currentRole ? t(`projects.members.roles.${currentRole}`) : null
  const showRoleMenu = Boolean(membership && roles.length > 1 && !stale)
  const roleMenu = (value: AssignableProjectRole | "") => (
    <OptionMenu<AssignableProjectRole>
      id={roleId}
      label={roleLabel}
      value={value}
      options={roles.map((role) => ({ value: role, label: t(`projects.members.roles.${role}`) }))}
      placeholder={t("organizations.members.chooseRole")}
      disabled={actionsDisabled}
      onChange={chooseRole}
    />
  )

  return (
    <li className="py-3">
      <div className="flex min-w-0 flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
        <h3 ref={rowHeading} tabIndex={-1} className="min-w-0 text-sm font-medium [overflow-wrap:anywhere]">
          {project.name}
        </h3>
        {roster.isSuccess && (
          <div className="flex min-w-0 items-center gap-2 sm:justify-end">
            {showRoleMenu ? (
              <div className="min-w-0 max-w-full sm:w-36">
                {roleMenu(edit?.role ?? roles.find((role) => role === currentRole) ?? "")}
              </div>
            ) : currentRoleLabel ? (
              <p className="text-sm text-muted-foreground">{currentRoleLabel}</p>
            ) : !adding && roles.length > 0 ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                aria-label={t("organizations.projectAccess.grantFor", { project: project.name })}
                disabled={actionsDisabled}
                onClick={() => chooseRole(roles.find((role) => role === "viewer") ?? roles[0])}
              >
                {t("organizations.projectAccess.grantShort")}
              </Button>
            ) : !adding && (
              <p className="text-sm text-muted-foreground">{t("organizations.projectAccess.noAccess")}</p>
            )}
            {canRevoke && (
              <MemberRowActionMenu
                label={t("projects.members.actionsFor", { name: memberName, project: project.name })}
                actions={[{
                  label: t("projects.members.revoke"),
                  destructive: true,
                  disabled: actionsDisabled || Boolean(edit),
                  select: revoke,
                }]}
              />
            )}
          </div>
        )}
      </div>
      {roster.isError ? (
        <div className="mt-1.5 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <p role="status">{t("organizations.projectAccess.rosterError")}</p>
          <Button type="button" variant="outline" size="sm" disabled={dialogBusy || roster.isFetching}
            onClick={() => void roster.refetch()}>
            {t("organizations.retry")}
          </Button>
        </div>
      ) : roster.isPending ? (
        <p role="status" className="mt-1.5 text-sm text-muted-foreground">{t("common.loading")}</p>
      ) : !edit && roles.length === 0 && (
        <p className="mt-1 text-xs text-muted-foreground">
          {t(canRevoke ? "organizations.projectAccess.roleProtected" : "organizations.projectAccess.readOnly")}
        </p>
      )}
      {edit && (
        <form className="mt-2 space-y-2" onSubmit={save}>
          {stale ? (
            <p role="status" className="text-sm text-muted-foreground">{t("organizations.projectAccess.accessChanged")}</p>
          ) : adding ? (
            <div className="space-y-1">
              <p className="text-sm text-muted-foreground">{t("projects.members.role")}</p>
              {roles.length > 1 ? roleMenu(edit.role) : (
                <p className="text-sm font-medium">{t(`projects.members.roles.${edit.role}`)}</p>
              )}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              {t("organizations.projectAccess.currentRole", { role: currentRoleLabel })}
            </p>
          )}
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" size="sm" variant="outline" disabled={dialogBusy} onClick={() => {
              setErrorMessage("")
              finishEdit()
            }}>
              {t("common.actions.cancel")}
            </Button>
            <Button ref={grantSubmit} type="submit" size="sm" disabled={stale || disabled} aria-busy={pending}>
              {t(pending ? "common.saving" : adding ? "organizations.projectAccess.grantShort" : "common.actions.saveChanges")}
            </Button>
          </div>
        </form>
      )}
      {errorMessage && <p role="alert" className="mt-2 text-sm text-destructive">{errorMessage}</p>}
    </li>
  )
}
