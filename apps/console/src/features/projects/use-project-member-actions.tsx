import { useState } from "react"
import { Pencil, UserRoundMinus } from "lucide-react"
import { useTranslation } from "react-i18next"
import { Button, useToast } from "@sb0rka/ui"
import { useConfirmDialog } from "@/components/confirm-dialog-provider"
import type { ProjectMember, ProjectResponse } from "./api"
import { useRemoveProjectMember, useUpdateProjectMemberRole } from "./hooks"
import { projectMemberErrorKey } from "./project-member-error"
import type { ProjectMemberPermissions } from "./project-member-roles"
import { ChangeProjectRoleDialog } from "./components/change-project-role-dialog"

const rowButtonClass = "size-9 p-0 lg:h-8 lg:w-auto lg:px-2"

export function useProjectMemberActions(project: ProjectResponse) {
  const { t } = useTranslation()
  const confirm = useConfirmDialog()
  const { showSuccess, showError } = useToast()
  const [editing, setEditing] = useState<{ subjectId: string; trigger?: HTMLButtonElement } | null>(null)
  const update = useUpdateProjectMemberRole(project.public_id)
  const remove = useRemoveProjectMember(project.public_id)
  const busy = update.isPending || remove.isPending
  const changeLabel = t("organizations.members.changeRole")
  const revokeLabel = t("projects.members.revoke")

  async function revoke(subjectId: string, name: string, trigger?: HTMLButtonElement) {
    const confirmed = await confirm({
      title: t("projects.members.revokeTitle", { name }),
      description: t("projects.members.revokeDescription", { project: project.name }),
      confirmText: revokeLabel,
      confirmVariant: "destructive",
      returnFocusTo: trigger,
    })
    if (!confirmed) return
    remove.mutate(subjectId, {
      onSuccess: () => showSuccess(t("projects.members.revoked")),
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
        returnFocusTo={editing.trigger}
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
  ) {
    const subjectId = member.subject_id

    return {
      changeRole: (
        <>
          {editRoles.length > 0 && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className={rowButtonClass}
              aria-label={t("projects.members.changeRoleFor", { name, project: project.name })}
              title={changeLabel}
              disabled={busy}
              onClick={(event) => setEditing({ subjectId, trigger: event.currentTarget })}
            >
              <Pencil className="size-4 lg:hidden" aria-hidden />
              <span className="hidden lg:inline">{changeLabel}</span>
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
          className={`${rowButtonClass} text-muted-foreground hover:bg-destructive/10 hover:text-destructive focus-visible:text-destructive`}
          aria-label={t("projects.members.revokeFor", { name, project: project.name })}
          title={revokeLabel}
          disabled={busy}
          onClick={(event) => void revoke(subjectId, name, event.currentTarget)}
        >
          <UserRoundMinus className="size-4 lg:hidden" aria-hidden />
          <span className="hidden lg:inline">{revokeLabel}</span>
        </Button>
      ),
    }
  }

  return { renderInlineActions }
}
