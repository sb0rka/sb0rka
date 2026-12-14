import { ApiError } from "@/lib/api-client"

export function addProjectMemberErrorKey(error: unknown) {
  if (error instanceof ApiError && error.status === 409) return "projects.members.alreadyMember"
  return projectMemberErrorKey(error)
}

export function projectMemberErrorKey(error: unknown) {
  if (error instanceof ApiError) {
    if (error.status === 403) return "organizations.errors.forbidden"
    if (error.status === 404) return "projects.members.unavailable"
    if (error.status === 409) return "organizations.errors.conflict"
  }
  return "organizations.errors.save"
}
