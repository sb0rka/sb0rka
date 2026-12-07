import type { AssignableProjectRole, ProjectResponse } from "@/features/projects/api"
import type { useProjectRosters } from "@/features/projects/hooks"
import { projectRolesActorCanAssign } from "@/features/projects/project-member-roles"

export interface GrantableProject {
  id: string
  name: string
  roles: AssignableProjectRole[]
  memberIds: Set<string>
}

export function projectsWithAssignableRoles(
  projects: ProjectResponse[],
  rosters: ReturnType<typeof useProjectRosters>,
  actorId: string,
): GrantableProject[] {
  return projects.flatMap((project, index) => {
    const roster = rosters[index]
    if (!roster.isSuccess) return []

    const members = roster.data.members
    const roles = projectRolesActorCanAssign(members.find((member) => member.subject_id === actorId)?.role)
    if (roles.length === 0) return []

    return [{
      id: project.public_id,
      name: project.name,
      roles,
      memberIds: new Set(members.map((member) => member.subject_id)),
    }]
  })
}

export function projectsAvailableToGrant(
  projects: GrantableProject[],
  recipientId: string,
  actorId: string,
) {
  if (recipientId === actorId) return []
  return projects.filter((project) => !project.memberIds.has(recipientId))
}
