import type { ProjectResponse } from "@/features/projects/api"
import type { useProjectMembers } from "@/features/projects/hooks"
import { projectRolesActorCanAssign } from "@/features/projects/project-member-roles"

export interface ProjectAccessRoster {
  project: ProjectResponse
  roster: ReturnType<typeof useProjectMembers>
}

function assignableRoles(roster: ProjectAccessRoster["roster"], actorId?: string) {
  const actorRole = roster.data?.members.find((member) => member.subject_id === actorId)?.role
  return projectRolesActorCanAssign(actorRole)
}

export function canGrantProjectAccess(roster: ProjectAccessRoster["roster"], actorId?: string) {
  // Keep the entry point available after a refresh error so the dialog can offer Retry.
  return assignableRoles(roster, actorId).length > 0
}

export function getGrantableProjects(rosters: ProjectAccessRoster[], actorId?: string) {
  return rosters.flatMap(({ project, roster }) => {
    if (!roster.isSuccess) return []
    const roles = assignableRoles(roster, actorId)
    if (!roles.length) return []
    return [{
      project,
      roles,
      memberIds: new Set(roster.data.members.map(({ subject_id }) => subject_id)),
      refreshing: roster.isFetching,
    }]
  })
}

export type GrantableProject = ReturnType<typeof getGrantableProjects>[number]
