import { queryOptions } from "@tanstack/react-query"
import { membershipQueryPolicy } from "@/lib/query-policy"
import { listProjectMembers } from "./api"

export const projectKeys = {
  all: ["projects"] as const,
  detail: (projectId: string) => [...projectKeys.all, projectId] as const,
  members: (projectId: string) => [...projectKeys.detail(projectId), "members"] as const,
  resources: (projectId: string) => [...projectKeys.detail(projectId), "resources"] as const,
  secrets: (projectId: string) => [...projectKeys.detail(projectId), "secrets"] as const,
  secretDetail: (projectId: string, secretId: string) =>
    [...projectKeys.secrets(projectId), secretId] as const,
  secretModels: (projectId: string, secretId: string) =>
    [...projectKeys.secretDetail(projectId, secretId), "models"] as const,
}

export function projectMembersOptions(projectId: string) {
  return queryOptions({
    ...membershipQueryPolicy,
    queryKey: projectKeys.members(projectId),
    queryFn: ({ signal }) => listProjectMembers(projectId, signal),
    enabled: Boolean(projectId),
  })
}
