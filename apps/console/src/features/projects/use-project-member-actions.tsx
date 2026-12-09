import { useState } from "react"
import { Pencil, UserRoundMinus } from "lucide-react"
import { useTranslation } from "react-i18next"
import { Button, useToast } from "@sb0rka/ui"
import { useConfirmDialog } from "@/components/confirm-dialog-provider"
import type { ProjectMember, ProjectResponse } from "./api"
import { useProjectMemberActionsPending, useRemoveProjectMember, useUpdateProjectMemberRole } from "./hooks"
import { projectMemberErrorKey } from "./project-member-error"
import type { ProjectMemberPermissions } from "./project-member-roles"
import { ChangeProjectRoleDialog } from "./components/change-project-role-dialog"

type ReturnFocusTo = HTMLElement | (() => HTMLElement | undefined)

function rowButtonClass(showLabels: boolean) {
  return showLabels ? "h-8 w-auto shrink-0 whitespace-nowrap px-2" : "size-9 shrink-0 p-0"
}

export function useProjectMemberActions(project: ProjectResponse) {
  const { t } = useTranslation()
  const confirm = useConfirmDialog()
  const { showSuccess, showError } = useToast()
  const [editing, setEditing] = useState<{ subjectId: string; returnFocusTo: ReturnFocusTo } | null>(null)
  const update = useUpdateProjectMemberRole(project.public_id)
  const remove = useRemoveProjectMember(project.public_id)
  const busy = useProjectMemberActionsPending(project.public_id)
  const changeLabel = t("organizations.members.changeRole")
  const revokeLabel = t("projects.members.revoke")

  function editRole(subjectId: string, returnFocusTo: ReturnFocusTo) {
    setEditing({ subjectId, returnFocusTo })
  }

  async function revoke(
    subjectId: string,
    name: string,
    returnFocusTo: ReturnFocusTo,
    confirmText = revokeLabel,
    onRemoved?: () => void,
  ) {
    const confirmed = await confirm({
      title: t("projects.members.revokeTitle", { name }),
      description: t("projects.members.revokeDescription", { project: project.name }),
      confirmText,
      confirmVariant: "destructive",
      returnFocusTo,
    })
    if (!confirmed) return
    remove.mutate(subjectId, {
      onSuccess: () => {
        showSuccess(t("projects.members.revoked"))
        onRemoved?.()
      },
      onError: (error) => showError(t(projectMemberErrorKey(error))),
    })
  }

  function renderRoleDialog(member: ProjectMember, name: string, editRoles: ProjectMemberPermissions["editRoles"]) {
    const subjectId = member.subject_id
    if (editing?.subjectId !== subjectId || (editRoles.length === 0 && !update.isPending)) return null

    return (
      <ChangeProjectRoleDialog
        name={name}
        projectName={project.name}
        currentRole={member.role}
        roles={editRoles}
        busy={update.isPending}
        error={update.error}
        returnFocusTo={editing.returnFocusTo}
        close={() => {
          update.reset()
          setEditing(null)
        }}
        save={(role) =>
          update.mutate({ subjectId, role }, {
            onSuccess: () => {
              showSuccess(t("projects.members.roleChanged"))
              setEditing(null)
            },
          })
        }
      />
    )
  }

  function renderInlineActions(
    member: ProjectMember,
    name: string,
    { editRoles, canRevoke }: ProjectMemberPermissions,
    showLabels: boolean,
  ) {
    const subjectId = member.subject_id
    const buttonClass = rowButtonClass(showLabels)

    return {
      changeRole: (
        <>
          {editRoles.length > 0 && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className={buttonClass}
              aria-label={t("projects.members.changeRoleFor", { name, project: project.name })}
              title={showLabels ? undefined : changeLabel}
              disabled={busy}
              onClick={(event) => editRole(subjectId, event.currentTarget)}
            >
              {showLabels ? changeLabel : <Pencil className="size-4" aria-hidden />}
            </Button>
          )}
          {renderRoleDialog(member, name, editRoles)}
        </>
      ),
      revokeAccess: canRevoke && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className={`${buttonClass} text-muted-foreground hover:bg-destructive/10 hover:text-destructive focus-visible:text-destructive`}
          aria-label={t("projects.members.revokeFor", { name, project: project.name })}
          title={showLabels ? undefined : revokeLabel}
          disabled={busy}
          onClick={(event) => void revoke(subjectId, name, event.currentTarget)}
        >
          {showLabels ? revokeLabel : <UserRoundMinus className="size-4" aria-hidden />}
        </Button>
      ),
    }
  }

  return { busy, editRole, revoke, renderInlineActions, renderRoleDialog }
}
