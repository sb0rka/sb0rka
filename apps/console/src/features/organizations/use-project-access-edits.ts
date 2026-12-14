import { useState } from "react"
import { useTranslation } from "react-i18next"
import { useToast } from "@sb0rka/ui"
import type { AssignableProjectRole, ProjectMember } from "@/features/projects/api"
import { useProjectsWithPendingMemberChanges, useSaveProjectAccess } from "@/features/projects/hooks"
import { addProjectMemberErrorKey, projectMemberErrorKey } from "@/features/projects/project-member-error"
import { projectMemberPermissions, projectRolesActorCanAssign } from "@/features/projects/project-member-roles"
import type { ProjectAccessRoster } from "./project-access-eligibility"

interface ProjectAccessEdit {
  memberId: string
  originalRole: ProjectMember["role"] | null
  role: AssignableProjectRole | null
  errorKey?: string
}

export function useProjectAccessEdits(projects: ProjectAccessRoster[], memberId: string, actorId?: string) {
  const { t } = useTranslation()
  const { showSuccess, showError } = useToast()
  const pending = useProjectsWithPendingMemberChanges()
  const { mutateAsync } = useSaveProjectAccess()
  const [drafts, setDrafts] = useState(new Map<string, ProjectAccessEdit>())
  const [saving, setSaving] = useState(false)

  const rows = projects.map(({ project, roster }) => {
    const projectId = project.public_id
    const members = roster.isSuccess ? roster.data.members : []
    const membership = members.find(({ subject_id }) => subject_id === memberId)
    const currentRole = membership?.role ?? null
    const permissions = membership && projectMemberPermissions(members, actorId)(membership)
    const actorRole = members.find(({ subject_id }) => subject_id === actorId)?.role
    const roles = permissions?.editRoles ?? projectRolesActorCanAssign(actorRole)
    const canRevoke = Boolean(permissions?.canRevoke)
    const canChoose = (role: AssignableProjectRole | null) => role === null ? canRevoke : roles.includes(role)
    const draft = drafts.get(projectId)
    const edit = draft?.memberId === memberId ? draft : undefined
    const stale = Boolean(edit && (!roster.isSuccess || edit.originalRole !== currentRole || !canChoose(edit.role)))
    const disabled = pending.has(projectId) || roster.isFetching

    function undo() {
      setDrafts((previous) => {
        const next = new Map(previous)
        next.delete(projectId)
        return next
      })
    }

    function chooseRole(role: AssignableProjectRole | null) {
      if (disabled || stale) return
      if (role === currentRole) return undo()
      if (!canChoose(role)) return
      setDrafts((previous) => new Map(previous).set(projectId, { memberId, originalRole: currentRole, role }))
    }

    return { project, roster, currentRole, roles, edit, stale, disabled, chooseRole, undo, canRevoke }
  })
  const edits = rows.flatMap(({ project, edit, stale, disabled }) =>
    edit ? [{ project, edit, stale, disabled }] : [],
  )
  const canSave = edits.length > 0 && edits.every(({ stale, disabled }) => !stale && !disabled)

  async function save() {
    if (!canSave || saving) return
    setSaving(true)
    // Each project has its own API request. Never replay a successful change on retry.
    const results = await Promise.allSettled(edits.map(({ project, edit }) =>
      mutateAsync({ projectId: project.public_id, subjectId: memberId, role: edit.role, adding: edit.originalRole === null }),
    ))
    const failed = new Map<string, ProjectAccessEdit>()
    results.forEach((result, index) => {
      if (result.status === "fulfilled") return
      const { project, edit } = edits[index]
      const errorKey = edit.originalRole === null ? addProjectMemberErrorKey(result.reason) : projectMemberErrorKey(result.reason)
      failed.set(project.public_id, { ...edit, errorKey })
    })
    setDrafts(failed)
    setSaving(false)
    if (!failed.size) {
      showSuccess(t("common.messages.changesSaved"))
    } else if (edits.length > 1) {
      showError(t("organizations.projectAccess.saveFailed", { saved: edits.length - failed.size, total: edits.length }))
    }
    return failed.keys().next().value ?? edits[0].project.public_id
  }

  return { rows, edits, canSave, saving, save, clear: () => setDrafts(new Map()) }
}

export type ProjectAccessRow = ReturnType<typeof useProjectAccessEdits>["rows"][number]
