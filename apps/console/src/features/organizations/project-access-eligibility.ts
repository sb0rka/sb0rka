import type { ProjectResponse } from "@/features/projects/api"
import type { useProjectMembers } from "@/features/projects/hooks"
import { projectRolesActorCanAssign } from "@/features/projects/project-member-roles"

export interface ProjectAccessRoster {
  project: ProjectResponse
  roster: ReturnType<typeof useProjectMembers>
}

export function canManageProjectAccess(roster: ProjectAccessRoster["roster"], actorId?: string) {
  // Keep the entry point available after a refresh error so the dialog can offer Retry.
  const actorRole = roster.data?.members.find((member) => member.subject_id === actorId)?.role
  return projectRolesActorCanAssign(actorRole).length > 0
}
