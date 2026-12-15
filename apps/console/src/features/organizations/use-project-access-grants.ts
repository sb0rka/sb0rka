import { useState } from "react"
import type { AssignableProjectRole } from "@/features/projects/api"
import { useGrantProjectAccess, useProjectsWithPendingMemberChanges } from "@/features/projects/hooks"
import { addProjectMemberErrorKey } from "@/features/projects/project-member-error"
import type { GrantableProject } from "./project-access-eligibility"

interface GrantSelection {
  projectName: string
  role: AssignableProjectRole
  errorKey?: string
}

export function useProjectAccessGrants(projects: GrantableProject[], memberId: string) {
  const pending = useProjectsWithPendingMemberChanges()
  const { mutateAsync } = useGrantProjectAccess()
  const [selections, setSelections] = useState(new Map<string, GrantSelection>())
  const [failure, setFailure] = useState<{ granted: number; total: number } | null>(null)
  const rows = projects.flatMap(({ project, memberIds, roles, refreshing }) => {
    if (memberIds.has(memberId)) return []
    const projectId = project.public_id
    const selection = selections.get(projectId)
    const disabled = pending.has(projectId) || refreshing

    return [{
      project,
      roles,
      selection: selection && roles.includes(selection.role) ? selection : undefined,
      disabled,
      selectRole(role: AssignableProjectRole | "") {
        if (disabled || (role && !roles.includes(role))) return
        setSelections((previous) => {
          const next = new Map(previous)
          if (role) next.set(projectId, { role, projectName: project.name })
          else next.delete(projectId)
          return next
        })
      },
    }]
  })
  const grants = rows.flatMap(({ project, selection, disabled }) =>
    selection ? [{ projectId: project.public_id, selection, disabled }] : [],
  )
  const grantIds = new Set(grants.map(({ projectId }) => projectId))
  const unavailable = Array.from(selections).filter(([projectId]) => !grantIds.has(projectId))
  const canGrant = grants.length > 0 && !unavailable.length && grants.every(({ disabled }) => !disabled)

  async function grant() {
    if (!canGrant) return false
    setFailure(null)
    // Each project has its own request. Retry failed grants without replaying successful ones.
    const results = await Promise.allSettled(grants.map(({ projectId, selection }) =>
      mutateAsync({ projectId, subjectId: memberId, role: selection.role }),
    ))
    const failed = new Map<string, GrantSelection>()
    results.forEach((result, index) => {
      if (result.status === "fulfilled") return
      const { projectId, selection } = grants[index]
      failed.set(projectId, { ...selection, errorKey: addProjectMemberErrorKey(result.reason) })
    })
    setSelections(failed)
    if (!failed.size) return true

    setFailure({ granted: grants.length - failed.size, total: grants.length })
    return false
  }

  function clearUnavailable() {
    setSelections(new Map(grants.map(({ projectId, selection }) => [projectId, selection])))
  }

  function clear() {
    setSelections(new Map())
    setFailure(null)
  }

  return { rows, selectedCount: selections.size, unavailable, canGrant, grant, failure, clearUnavailable, clear }
}

export type ProjectAccessGrant = ReturnType<typeof useProjectAccessGrants>["rows"][number]
