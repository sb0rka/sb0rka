import type { ProjectResponse } from "./api"

export function isOrganizationProject(project: ProjectResponse) {
  // The API bills personal projects to their owner and organization projects to a user.
  return Boolean(
    project.owner_subject_id &&
    project.billing_subject_id &&
    project.owner_subject_id !== project.billing_subject_id,
  )
}
