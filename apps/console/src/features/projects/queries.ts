import { queryOptions } from "@tanstack/react-query"
import { membershipQueryPolicy } from "@/lib/query-policy"
import { listProjectMembers } from "./api"

export const projectKeys = {
  all: ["projects"] as const,
  detail: (projectId: string) => [...projectKeys.all, projectId] as const,
  members: (projectId: string) => [...projectKeys.detail(projectId), "members"] as const,
}

export function projectMembersOptions(projectId: string) {
  return queryOptions({
    ...membershipQueryPolicy,
    queryKey: projectKeys.members(projectId),
    queryFn: ({ signal }) => listProjectMembers(projectId, signal),
    enabled: Boolean(projectId),
  })
}
