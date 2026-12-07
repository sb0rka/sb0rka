import { useState } from "react"
import { Pencil, UserRoundMinus } from "lucide-react"
import { useTranslation } from "react-i18next"
import { Button, DropdownMenuItem, useToast } from "@sb0rka/ui"
import { useConfirmDialog } from "@/components/confirm-dialog-provider"
import { OrganizationActionMenu } from "@/features/organizations/components"
import type { ProjectMember, ProjectResponse } from "./api"
import { useRemoveProjectMember, useUpdateProjectMemberRole } from "./hooks"
import { projectMemberErrorKey } from "./project-member-error"
import type { ProjectMemberPermissions } from "./project-member-roles"
import { ChangeProjectRoleDialog } from "./components/change-project-role-dialog"

const rowButtonClass = "size-9 p-0 lg:h-8 lg:w-auto lg:px-2"

export function useProjectMemberActions(project: ProjectResponse, presentation: "menu" | "inline" = "menu") {
  const { t } = useTranslation()
  const confirm = useConfirmDialog()
  const { showSuccess, showError } = useToast()
  const [editingId, setEditingId] = useState<string | null>(null)
  const update = useUpdateProjectMemberRole(project.public_id)
  const remove = useRemoveProjectMember(project.public_id)
  const busy = update.isPending || remove.isPending

  async function revoke(subjectId: string, name: string) {
    const confirmed = await confirm({
      title: t("projects.members.revokeTitle", { name }),
      description: t("projects.members.revokeDescription", { project: project.name }),
      confirmText: t("projects.members.revoke"),
      confirmVariant: "destructive",
    })
    if (!confirmed) return
    remove.mutate(subjectId, {
      onSuccess: () => showSuccess(t("projects.members.revoked")),
      onError: (error) => showError(t(projectMemberErrorKey(error))),
    })
  }

  function renderActions(
    member: ProjectMember,
    name: string,
    { editRoles, canRevoke }: ProjectMemberPermissions,
  ) {
    const canEdit = editRoles.length > 0
    const hasActions = canEdit || canRevoke
    const changeLabel = t("organizations.members.changeRole")
    const revokeLabel = t("projects.members.revoke")

    return (
      <>
        {hasActions && presentation === "inline" && (
          <div className="flex flex-col items-end gap-1 lg:flex-row lg:justify-end">
            {canEdit && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className={rowButtonClass}
                aria-label={t("projects.members.changeRoleFor", { name, project: project.name })}
                title={changeLabel}
                disabled={busy}
                onClick={() => setEditingId(member.subject_id)}
              >
                <Pencil className="size-4 lg:hidden" aria-hidden />
                <span className="hidden lg:inline">{changeLabel}</span>
              </Button>
            )}
            {canRevoke && (
              <Button
                type="button"
                variant="delete"
                size="sm"
                className={rowButtonClass}
                aria-label={t("projects.members.revokeFor", { name, project: project.name })}
                title={revokeLabel}
                disabled={busy}
                onClick={() => void revoke(member.subject_id, name)}
              >
                <UserRoundMinus className="size-4 lg:hidden" aria-hidden />
                <span className="hidden lg:inline">{revokeLabel}</span>
              </Button>
            )}
          </div>
        )}
        {hasActions && presentation === "menu" && (
          <OrganizationActionMenu
            label={t("projects.members.actionsFor", { name, project: project.name })}
            disabled={busy}
          >
            {canEdit && (
              <DropdownMenuItem onSelect={() => setEditingId(member.subject_id)}>
                {changeLabel}
              </DropdownMenuItem>
            )}
            {canRevoke && (
              <DropdownMenuItem
                className="text-destructive focus:text-destructive"
                onSelect={() => void revoke(member.subject_id, name)}
              >
                {revokeLabel}
              </DropdownMenuItem>
            )}
          </OrganizationActionMenu>
        )}
        {editingId === member.subject_id && (canEdit || update.isPending) && (
          <ChangeProjectRoleDialog
            name={name}
            projectName={project.name}
            currentRole={member.role}
            roles={editRoles}
            busy={update.isPending}
            error={update.error}
            close={() => {
              update.reset()
              setEditingId(null)
            }}
            save={(role) =>
              update.mutate({ subjectId: member.subject_id, role }, {
                onSuccess: () => {
                  showSuccess(t("projects.members.roleChanged"))
                  setEditingId(null)
                },
              })
            }
          />
        )}
      </>
    )
  }

  return { busy, renderActions }
}
