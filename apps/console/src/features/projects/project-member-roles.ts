import { assignableProjectRoles, type AssignableProjectRole, type ProjectMember } from "./api"

export const projectRoleRank = { agent: 0, viewer: 1, editor: 2, admin: 3, owner: 4 } as const

export interface ProjectMemberPermissions {
  editRoles: AssignableProjectRole[]
  canRevoke: boolean
}

export function projectRolesActorCanAssign(role: ProjectMember["role"] | undefined) {
  if (role !== "owner" && role !== "admin") return []
  return assignableProjectRoles.filter((candidate) => projectRoleRank[candidate] < projectRoleRank[role])
}

export function projectMemberPermissions(members: ProjectMember[], actorId: string | undefined) {
  const actorRole = members.find((member) => member.subject_id === actorId)?.role
  const assignableRoles = projectRolesActorCanAssign(actorRole)
  const ownerCount = members.filter((member) => member.role === "owner").length

  return (member: ProjectMember): ProjectMemberPermissions => {
    if (member.subject_id === actorId || (actorRole !== "owner" && actorRole !== "admin")) {
      return { editRoles: [], canRevoke: false }
    }
    const canEdit = member.role !== "agent" && projectRoleRank[member.role] < projectRoleRank[actorRole]
    const canRevoke = member.role === "owner"
      ? actorRole === "owner" && ownerCount > 1
      : actorRole === "owner" || member.role !== "admin"
    return { editRoles: canEdit ? assignableRoles : [], canRevoke }
  }
}
