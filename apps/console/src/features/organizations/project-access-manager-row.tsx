import { useId, useLayoutEffect, useRef, useState, type FormEvent } from "react"
import { createPortal } from "react-dom"
import { ArrowRight } from "lucide-react"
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
  editFooter: HTMLDivElement | null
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
  editFooter,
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

  function chooseRole(role: AssignableProjectRole) {
    if (actionsDisabled || stale || !roles.includes(role)) return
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
        setErrorMessage(t(errorKey(error)))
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
        setErrorMessage(t(projectMemberErrorKey(error)))
      }
    })
  }

  const currentAccess = currentRole ? t(`projects.members.roles.${currentRole}`) : t("organizations.projectAccess.noAccess")
  const showRoleMenu = !stale && (roles.length > 0 || canRevoke)

  return (
    <li className="py-3 last:pb-0">
      <div className="grid min-w-0 items-center gap-2 min-[440px]:grid-cols-[minmax(0,1fr)_11.5rem] min-[440px]:gap-4">
        <h3 ref={rowHeading} tabIndex={-1} className="min-w-0 text-sm font-medium [overflow-wrap:anywhere]">
          {project.name}
        </h3>
        {roster.isSuccess && (showRoleMenu ? (
          <OptionMenu<AssignableProjectRole>
            id={roleId}
            label={roleLabel}
            value={edit?.role ?? roles.find((role) => role === currentRole) ?? ""}
            options={[...roles].reverse().map((role) => ({ value: role, label: t(`projects.members.roles.${role}`) }))}
            placeholder={currentAccess}
            triggerClassName={edit ? "border-muted-foreground" : !currentRole ? "text-muted-foreground" : undefined}
            disabled={actionsDisabled}
            wrapLabel
            onChange={chooseRole}
            destructiveAction={canRevoke && !edit ? {
              label: t("projects.members.revoke"),
              ariaLabel: t("projects.members.revokeFor", { name: memberName, project: project.name }),
              onSelect: revoke,
            } : undefined}
          />
        ) : (
          <p className="text-sm text-muted-foreground min-[440px]:pl-4">{currentAccess}</p>
        ))}
      </div>
      {roster.isError ? (
        <div className="mt-1.5 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <p role="status">{t("organizations.projectAccess.rosterError")}</p>
          <Button type="button" variant="outline" disabled={dialogBusy || roster.isFetching}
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
      {/* Keep validation and mutations with the row while its controls stay visible during scrolling. */}
      {edit && editFooter && createPortal(
        <form className="flex flex-wrap items-center gap-x-3 gap-y-2" onSubmit={save}>
          {stale || errorMessage ? (
            <p role="alert" className="w-full text-sm text-destructive">
              {stale ? t("organizations.projectAccess.accessChanged") : errorMessage}
            </p>
          ) : (
            <p role="status" className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              <span className="sr-only">{t("organizations.projectAccess.changeSummary", {
                project: project.name,
                from: currentAccess,
                to: t(`projects.members.roles.${edit.role}`),
              })}</span>
              <span aria-hidden>{currentAccess}</span>
              <ArrowRight aria-hidden className="size-4" />
              <span aria-hidden className="font-medium text-foreground">{t(`projects.members.roles.${edit.role}`)}</span>
            </p>
          )}
          <div className="ml-auto flex flex-wrap justify-end gap-2 [&>button]:px-3 max-[440px]:[&>button]:px-2 max-[440px]:[&>button]:text-xs">
            <Button type="button" variant="outline" disabled={dialogBusy} onClick={() => {
              setErrorMessage("")
              finishEdit()
            }}>
              {t("common.actions.cancel")}
            </Button>
            <Button type="submit" disabled={stale || disabled} aria-busy={pending}>
              {t(pending ? "common.saving" : adding ? "organizations.projectAccess.grantShort" : "common.actions.saveChanges")}
            </Button>
          </div>
        </form>,
        editFooter,
      )}
      {!edit && errorMessage && <p role="alert" className="mt-2 text-sm text-destructive">{errorMessage}</p>}
    </li>
  )
}
