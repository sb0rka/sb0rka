import { useQuery, useMutationState, useMutation, useQueryClient, useQueries, type UseQueryOptions } from "@tanstack/react-query"
import { useEffect, useMemo, useRef } from "react"
import { useTranslation } from "react-i18next"
import { useAuth } from "@/features/auth/auth-provider"
import { databasesEnabled } from "@/features/system/info"
import {
  listProjects,
  listProjectMembers,
  addProjectMember,
  updateProjectMemberRole,
  removeProjectMember,
  listDatabases,
  createDatabase,
  createProject,
  updateProject,
  deactivateProject,
  getProject,
  listTables,
  listSecrets,
  listResourceTags,
  attachResourceTag,
  detachResourceTag,
  getDatabase,
  updateDatabase,
  getDatabaseUri,
  runDatabaseQuery,
  deleteDatabase,
  getSecret,
  getSecretModels,
  setSecretModels,
  createSecret,
  updateSecretValue,
  revealSecretValue,
  disableSecret,
  revealSecretVersion,
  listResources,
  getResourceMetricTimeseries,
  fetchQueryRunnerSchema,
  deleteSecret,
  updateSecretMetadata,
} from "./api"
import { mayAffectExplorerSchema } from "./may-affect-explorer-schema"
import {
  databaseStatusKey,
  databaseSyncStatusNeedsPolling,
} from "./components/get-database-status-label"
import type {
  ProjectResponse,
  ProjectListResponse,
  AssignableProjectRole,
  DatabaseListResponse,
  CreateDatabaseRequest,
  CreateProjectRequest,
  UpdateProjectRequest,
  SecretListResponse,
  CreateSecretRequest,
  UpdateSecretValueRequest,
  AttachResourceTagRequest,
  ProjectTagListResponse,
  DatabaseResponse,
  UpdateDatabaseRequest,
  SecretResponse,
  LLMModel,
  LLMModelListResponse,
  RevealSecretValueResponse,
  ProjectResourceListResponse,
  ObservabilityMetricPoint,
  ResourceMetricTimeseries,
  RunDatabaseQueryRequest,
  RunDatabaseQueryResponse,
  UpdateSecretMetadataRequest,
} from "./api"
import { useToast } from "@sb0rka/ui"
import {
  formatKeyDigestPreview,
  getCurrentLlmKeyDigest,
  isLlmKeySecret,
} from "./llm-keys-utils"
import { classifySecret, type SecretCategory } from "./secret-filters"

const PROJECTS_KEY = ["projects"] as const
const DATABASE_HEALTH_CHECK_INTERVAL_MS = 30_000
const PROJECT_TIMESERIES_METRICS = [
  "active_connections",
  "db_size_rate",
  "db_size",
  "net_receive",
  "net_transmit",
] as const

export type ProjectTimeseriesMetric = (typeof PROJECT_TIMESERIES_METRICS)[number]
export type ProjectMetricsTimeseries = Record<ProjectTimeseriesMetric, ResourceMetricTimeseries>

export interface ProjectMetricTimeseriesResult {
  unit: string
  points: ObservabilityMetricPoint[]
  byResource: { resourceId: string; points: ObservabilityMetricPoint[] }[]
}

const DATABASE_SYNC_STATUS_POLL_MS = 5_000

export function useProjects() {
  const { isAuthenticated } = useAuth()

  return useQuery<ProjectListResponse>({
    queryKey: PROJECTS_KEY,
    queryFn: listProjects,
    enabled: isAuthenticated,
  })
}

const projectMembersKey = (id: string) => ["projects", id, "members"] as const

function projectMembersOptions(projectId: string) {
  return {
    queryKey: projectMembersKey(projectId),
    queryFn: () => listProjectMembers(projectId),
    enabled: Boolean(projectId),
    staleTime: 0,
    refetchOnWindowFocus: true,
  }
}

export function useProjectMembers(projectId: string) {
  return useQuery(projectMembersOptions(projectId))
}

export function useProjectRosters(projectIds: string[]) {
  return useQueries({ queries: projectIds.map(projectMembersOptions) })
}

const projectMemberActionsKey = ["projects", "members"] as const

interface SaveProjectAccess {
  projectId: string
  subjectId: string
  role: AssignableProjectRole | null
  adding: boolean
}

export function useProjectsWithPendingMemberChanges() {
  const ids = useMutationState({
    filters: { mutationKey: projectMemberActionsKey, status: "pending" },
    select: ({ options, state }) => {
      // The access dialog chooses the project at submit time, unlike single-project actions.
      const projectId = options.mutationKey?.[2]
      return typeof projectId === "string" ? projectId : (state.variables as SaveProjectAccess).projectId
    },
  })
  return new Set(ids)
}

export function useProjectMemberActionsPending(projectId: string) {
  return useProjectsWithPendingMemberChanges().has(projectId)
}

export function useUpdateProjectMemberRole(projectId: string) {
  const client = useQueryClient()
  return useMutation({
    mutationKey: [...projectMemberActionsKey, projectId],
    mutationFn: ({ subjectId, role }: { subjectId: string; role: AssignableProjectRole }) =>
      updateProjectMemberRole(projectId, subjectId, role),
    onSettled: () => client.invalidateQueries({ queryKey: projectMembersKey(projectId) }),
  })
}

export function useRemoveProjectMember(projectId: string) {
  const client = useQueryClient()
  return useMutation({
    mutationKey: [...projectMemberActionsKey, projectId],
    mutationFn: (subjectId: string) => removeProjectMember(projectId, subjectId),
    onSettled: () => client.invalidateQueries({ queryKey: projectMembersKey(projectId) }),
  })
}

export function useSaveProjectAccess() {
  const client = useQueryClient()
  return useMutation({
    mutationKey: projectMemberActionsKey,
    mutationFn: async ({ projectId, subjectId, role, adding }: SaveProjectAccess) => {
      if (role === null) return removeProjectMember(projectId, subjectId)
      return adding ? addProjectMember(projectId, subjectId, role) : updateProjectMemberRole(projectId, subjectId, role)
    },
    onSettled: (_data, _error, { projectId }) => client.invalidateQueries({ queryKey: projectMembersKey(projectId) }),
  })
}

export function useDatabases(projectId: string) {
  const { isAuthenticated } = useAuth()

  return useQuery<DatabaseListResponse>({
    queryKey: ["projects", projectId, "databases"],
    queryFn: () => listDatabases(projectId),
    enabled: databasesEnabled && isAuthenticated && !!projectId,
    refetchInterval: (query) => {
      const rows = query.state.data?.dbis
      if (!rows?.length) return false
      return rows.some(databaseSyncStatusNeedsPolling)
        ? DATABASE_SYNC_STATUS_POLL_MS
        : false
    },
  })
}

export function useDatabaseStatusToasts(projectId: string, databases: DatabaseResponse[]) {
  const { t } = useTranslation();
  const { isAuthenticated } = useAuth();
  const { showSuccess, showError } = useToast();
  const prevSyncStateRef = useRef<Map<string, string | undefined>>(new Map())

  useEffect(() => {
    prevSyncStateRef.current = new Map();
  }, [projectId])

  const queries = useQueries({
    queries: databases.map((db) => ({
      queryKey: ["projects", projectId, "resources", db.public_id, "database"],
      queryFn: () => getDatabase(projectId, db.public_id),
      enabled: databasesEnabled && isAuthenticated && !!projectId,
      refetchInterval: (query: {
        state: { data?: DatabaseResponse }
      }) => {
        const row = query.state.data
        if (!row) return 3000
        return databaseSyncStatusNeedsPolling(row) ? 3000 : false
      }
    })),
  })

  useEffect(() => {
    for (const query of queries) {
      const db = query.data
      if (!db) continue
      const prev = prevSyncStateRef.current.get(db.public_id)
      const curr = databaseStatusKey(db)
      const name = db.name || db.public_id

      if (prev === undefined) {
        prevSyncStateRef.current.set(db.public_id, curr)
        continue
      }

      if (prev !== curr) {
        if (curr === "pending" && prev !== "pending") {
          showSuccess(t("databases.ongoingToast", { name }))
        } else if (curr === "online") {
          showSuccess(t("databases.onlineToast", { name }))
        } else if (curr === "failed") {
          showError(t("databases.createError", { name }))
        }
        prevSyncStateRef.current.set(db.public_id, curr)
      }
    }
  }, [queries, t, showSuccess, showError])
}

export function useCreateDatabase(projectId: string) {
  const qc = useQueryClient()

  return useMutation({
    mutationFn: (data: CreateDatabaseRequest) => createDatabase(projectId, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["projects", projectId, "databases"] })
      qc.invalidateQueries({ queryKey: ["projects", projectId, "resources"] })
    },
  })
}

export function useDatabase(projectId: string, resourceId?: string) {
  const { isAuthenticated } = useAuth()

  return useQuery<DatabaseResponse>({
    queryKey: ["projects", projectId, "resources", resourceId, "database"],
    queryFn: () => getDatabase(projectId, resourceId as string),
    enabled: databasesEnabled && isAuthenticated && !!projectId && resourceId !== undefined,
    refetchInterval: (query) => {
      const row = query.state.data
      if (!row) return false
      return databaseSyncStatusNeedsPolling(row)
        ? DATABASE_SYNC_STATUS_POLL_MS
        : false
    },
  })
}

export function useUpdateDatabase(projectId: string, resourceId?: string) {
  const qc = useQueryClient()

  return useMutation({
    mutationFn: (data: UpdateDatabaseRequest) =>
      updateDatabase(projectId, resourceId as string, data),
    onSuccess: () => {
      qc.invalidateQueries({
        queryKey: ["projects", projectId, "resources", resourceId, "database"],
      })
      qc.invalidateQueries({ queryKey: ["projects", projectId, "databases"] })
      qc.invalidateQueries({ queryKey: ["projects", projectId, "resources"] })
    },
  })
}

export function useDatabaseUri(
  projectId: string,
  resourceId?: string,
  enabled = false,
) {
  const { isAuthenticated } = useAuth()

  return useQuery<string>({
    queryKey: ["projects", projectId, "resources", resourceId, "database", "uri"],
    queryFn: () => getDatabaseUri(projectId, resourceId as string),
    enabled: databasesEnabled && isAuthenticated && !!projectId && resourceId !== undefined && enabled,
  })
}

export function useRunDatabaseQuery() {
  const qc = useQueryClient()

  return useMutation<RunDatabaseQueryResponse, Error, RunDatabaseQueryRequest>({
    mutationFn: runDatabaseQuery,
    onError: (_error, variables) => {
      qc.invalidateQueries({
        queryKey: ["projects", variables.project_id, "dataExplorer", "databaseHealth"],
      })
    },
    onSuccess: (_data, variables) => {
      const healthQueryKey = ["projects", variables.project_id, "dataExplorer", "databaseHealth"]
      qc.setQueryData<DataExplorerDatabaseHealth[]>(
        healthQueryKey,
        (current) => {
          if (!current) return current
          return current.map((item) =>
            item.database.public_id === variables.database_id
              ? { ...item, status: "healthy", errorMessage: undefined }
              : item,
          )
        },
      )
      const hasNotConnectedDatabases = qc
        .getQueryData<DataExplorerDatabaseHealth[]>(healthQueryKey)
        ?.some((item) => item.status !== "healthy")
      if (hasNotConnectedDatabases) {
        qc.invalidateQueries({ queryKey: healthQueryKey })
      }
      if (!mayAffectExplorerSchema(variables.query)) return
      qc.invalidateQueries({
        queryKey: ["projects", variables.project_id, "dataExplorer", "schema"],
      })
    },
  })
}

export interface DataExplorerColumnNode {
  name: string
  data_type: string
  is_nullable: boolean
  is_pk: boolean
}

export interface DataExplorerTableNode {
  schema: string
  name: string
  columns: DataExplorerColumnNode[]
}

export interface DataExplorerDatabaseNode {
  database: DatabaseResponse
  tables: DataExplorerTableNode[]
}

export interface DataExplorerDatabaseHealth {
  database: DatabaseResponse
  status: "healthy" | "unhealthy" | "checking"
  errorMessage?: string
}

export function useDataExplorerSchema(projectId: string) {
  const { isAuthenticated } = useAuth()

  return useQuery<DataExplorerDatabaseNode[]>({
    queryKey: ["projects", projectId, "dataExplorer", "schema"],
    queryFn: async () => {
      const { dbis } = await listDatabases(projectId)
      const out: DataExplorerDatabaseNode[] = []

      for (const database of dbis) {
        const payload = await fetchQueryRunnerSchema({
          project_id: projectId,
          database_id: database.public_id,
        })
        const tables: DataExplorerTableNode[] = payload.tables.map((t) => ({
          schema: t.schema,
          name: t.name,
          columns: t.columns.map((c) => ({
            name: c.name,
            data_type: c.data_type,
            is_nullable: c.is_nullable,
            is_pk: c.is_pk,
          })),
        }))
        out.push({ database, tables })
      }

      return out
    },
    enabled: databasesEnabled && isAuthenticated && !!projectId,
  })
}

export function useDataExplorerDatabaseHealth(projectId: string) {
  const { isAuthenticated } = useAuth()

  return useQuery<DataExplorerDatabaseHealth[]>({
    queryKey: ["projects", projectId, "dataExplorer", "databaseHealth"],
    queryFn: async () => {
      const { dbis } = await listDatabases(projectId)

      const checks = await Promise.all(
        dbis.map(async (database): Promise<DataExplorerDatabaseHealth> => {
          try {
            await runDatabaseQuery({
              project_id: projectId,
              database_id: database.public_id,
              query: "SELECT 1;",
            })

            return {
              database,
              status: "healthy",
            }
          } catch (error) {
            const errorMessage =
              error instanceof Error && error.message.length > 0
                ? error.message
                : "Health check failed"

            return {
              database,
              status: "unhealthy",
              errorMessage,
            }
          }
        }),
      )

      return checks
    },
    enabled: databasesEnabled && isAuthenticated && !!projectId,
    refetchInterval: DATABASE_HEALTH_CHECK_INTERVAL_MS,
  })
}

export {
  useAiQueryChat,
  type AiQueryChatErrorMessage,
  type AiQueryChatFixMessage,
  type AiQueryChatMessage,
  type AiQueryChatSendPayload,
  type AiQueryChatSqlMessage,
  type AiQueryChatUserFixMessage,
  type AiQueryChatUserTextMessage,
} from "./use-ai-query-chat"

export function useDeactivateResource(projectId: string, resourceId?: string) {
  const qc = useQueryClient()

  return useMutation({
    mutationFn: () => deleteDatabase(projectId, resourceId as string),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["projects", projectId, "databases"] })
      qc.invalidateQueries({ queryKey: ["projects", projectId, "secrets"] })
      qc.invalidateQueries({ queryKey: ["projects", projectId, "resources"] })
      qc.invalidateQueries({
        queryKey: ["projects", projectId, "resources", resourceId, "database"],
      })
    },
  })
}

export function useResourceTags(projectId: string, resourceId?: string) {
  const { isAuthenticated } = useAuth()

  return useQuery<ProjectTagListResponse>({
    queryKey: ["projects", projectId, "resources", resourceId, "tags"],
    queryFn: () => listResourceTags(projectId, resourceId as string),
    enabled: isAuthenticated && !!projectId && resourceId !== undefined,
  })
}

export function useAttachResourceTag(projectId: string) {
  const qc = useQueryClient()

  return useMutation({
    mutationFn: ({
      resourceId,
      data,
    }: {
      resourceId: string
      data: AttachResourceTagRequest
    }) => attachResourceTag(projectId, resourceId, data),
    onSuccess: (_tag, variables) => {
      qc.invalidateQueries({
        queryKey: ["projects", projectId, "resources", variables.resourceId, "tags"],
      })
    },
  })
}

export function useDetachResourceTag(projectId: string) {
  const qc = useQueryClient()

  return useMutation({
    mutationFn: ({
      resourceId,
      tagId,
    }: {
      resourceId: string
      tagId: number
    }) => detachResourceTag(projectId, resourceId, tagId),
    onSuccess: (_result, variables) => {
      qc.invalidateQueries({
        queryKey: ["projects", projectId, "resources", variables.resourceId, "tags"],
      })
    },
  })
}

export function useCreateProject() {
  const qc = useQueryClient()

  return useMutation({
    mutationFn: (data: CreateProjectRequest) => createProject(data),
    onSuccess: (created) => {
      qc.setQueryData<ProjectListResponse>(PROJECTS_KEY, (old) => {
        if (!old) return { projects: [created] }
        return { projects: [...old.projects, created] }
      })
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: PROJECTS_KEY })
    },
  })
}

export function useUpdateProject() {
  const qc = useQueryClient()

  return useMutation({
    mutationFn: ({ id, ...data }: UpdateProjectRequest & { id: string }) =>
      updateProject(id, data),
    onMutate: async (variables) => {
      await qc.cancelQueries({ queryKey: PROJECTS_KEY })
      const previous = qc.getQueryData<ProjectListResponse>(PROJECTS_KEY)

      qc.setQueryData<ProjectListResponse>(PROJECTS_KEY, (old) => {
        if (!old) return old
        return {
          projects: old.projects.map((p) =>
            p.public_id === variables.id
              ? {
                  ...p,
                  ...(variables.name !== undefined && { name: variables.name }),
                  ...(variables.description !== undefined && {
                    description: variables.description,
                  }),
                }
              : p,
          ),
        }
      })

      return { previous }
    },
    onError: (_err, _vars, context) => {
      if (context?.previous) {
        qc.setQueryData(PROJECTS_KEY, context.previous)
      }
    },
    onSettled: (_data, _error, variables) => {
      qc.invalidateQueries({ queryKey: PROJECTS_KEY })
      qc.invalidateQueries({ queryKey: ["projects", variables.id] })
    },
  })
}

export function useDeactivateProject() {
  const qc = useQueryClient()

  return useMutation({
    mutationFn: (projectId: string) => deactivateProject(projectId),
    onMutate: async (projectId) => {
      await qc.cancelQueries({ queryKey: PROJECTS_KEY })
      const previous = qc.getQueryData<ProjectListResponse>(PROJECTS_KEY)

      qc.setQueryData<ProjectListResponse>(PROJECTS_KEY, (old) => {
        if (!old) return old
        return {
          projects: old.projects.filter((p) => p.public_id !== projectId),
        }
      })

      return { previous }
    },
    onError: (_err, _id, context) => {
      if (context?.previous) {
        qc.setQueryData(PROJECTS_KEY, context.previous)
      }
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: PROJECTS_KEY })
    },
  })
}

export function useProject(projectId: string) {
  const { isAuthenticated } = useAuth()

  return useQuery<ProjectResponse>({
    queryKey: ["projects", projectId],
    queryFn: () => getProject(projectId),
    enabled: isAuthenticated && !!projectId,
  })
}

export function useSecrets(projectId: string) {
  const { isAuthenticated } = useAuth()

  return useQuery<SecretListResponse>({
    queryKey: ["projects", projectId, "secrets"],
    queryFn: () => listSecrets(projectId),
    enabled: isAuthenticated && !!projectId,
    refetchOnWindowFocus: "always",
  })
}

export function useCreateSecret(projectId: string) {
  const qc = useQueryClient()

  return useMutation({
    mutationFn: (data: CreateSecretRequest) => createSecret(projectId, data),
    onSuccess: async (created) => {
      const secretsKey = ["projects", projectId, "secrets"] as const

      // A list request started before creation could overwrite the new row.
      await qc.cancelQueries({ queryKey: secretsKey, exact: true })

      // The create response is enough to classify a user secret, so the list
      // filter does not wait on a follow-up detail fetch.
      qc.setQueryData([...secretsKey, created.public_id], created)
      qc.setQueryData<SecretListResponse>(secretsKey, (current) => {
        if (current?.secrets.some((secret) => secret.public_id === created.public_id)) {
          return current
        }

        return {
          project_id: current?.project_id ?? created.project_id,
          secrets: [created, ...(current?.secrets ?? [])],
        }
      })

      void qc.invalidateQueries({ queryKey: secretsKey })
      void qc.invalidateQueries({ queryKey: ["projects", projectId, "resources"] })
    },
  })
}

export function useUpdateSecretValue(projectId: string) {
  const qc = useQueryClient()

  return useMutation({
    mutationFn: ({
      resourceId,
      ...data
    }: UpdateSecretValueRequest & { resourceId: string }) =>
      updateSecretValue(projectId, resourceId, data),
    onSuccess: (_result, variables) => {
      qc.invalidateQueries({ queryKey: ["projects", projectId, "secrets"] })
      qc.invalidateQueries({
        queryKey: ["projects", projectId, "secrets", variables.resourceId],
      })
      qc.invalidateQueries({ queryKey: ["projects", projectId, "resources"] })
      qc.invalidateQueries({
        queryKey: [
          "projects",
          projectId,
          "resources",
          variables.resourceId,
          "secret",
          "value",
        ],
      })
    },
  })
}

export function useResources(projectId: string) {
  const { isAuthenticated } = useAuth()

  return useQuery<ProjectResourceListResponse>({
    queryKey: ["projects", projectId, "resources"],
    queryFn: () => listResources(projectId),
    enabled: isAuthenticated && !!projectId,
  })
}

export function useSecret(
  projectId: string,
  secretId: string,
  options?: Pick<UseQueryOptions<SecretResponse>, "refetchOnWindowFocus">,
) {
  const { isAuthenticated } = useAuth()

  return useQuery<SecretResponse>({
    queryKey: ["projects", projectId, "secrets", secretId],
    queryFn: () => getSecret(projectId, secretId),
    enabled: isAuthenticated && !!projectId && !!secretId,
    ...options,
  })
}

export function useRevealSecretValue(projectId: string, resourceId?: string) {
  return useMutation<RevealSecretValueResponse>({
    mutationFn: () => revealSecretValue(projectId, resourceId as string),
  })
}

export function useDeleteSecret(projectId: string, resourceId?: string) {
  const qc = useQueryClient()

  return useMutation({
    mutationFn: () => deleteSecret(projectId, resourceId as string),
    onSuccess: async () => {
      const secretsKey = ["projects", projectId, "secrets"] as const
      const resourcesKey = ["projects", projectId, "resources"] as const

      // A list GET that started before the delete can land after setQueryData
      // and put the deleted secret back until the next refetch.
      await Promise.all([
        qc.cancelQueries({ queryKey: secretsKey, exact: true }),
        qc.cancelQueries({ queryKey: resourcesKey, exact: true }),
      ])

      if (resourceId) {
        qc.setQueryData<SecretListResponse>(secretsKey, (old) => {
          if (!old) return old
          return {
            ...old,
            secrets: old.secrets.filter((secret) => secret.public_id !== resourceId),
          }
        })
        qc.setQueryData<ProjectResourceListResponse>(resourcesKey, (old) => {
          if (!old) return old
          return {
            ...old,
            resources: old.resources.filter((resource) => resource.public_id !== resourceId),
          }
        })
      }

      void qc.invalidateQueries({ queryKey: secretsKey, exact: true })
      void qc.invalidateQueries({ queryKey: resourcesKey, exact: true })
    },
  })
}

/** Fetches secret plaintext when the detail view is open (same API as reveal). */
export function useSecretValue(projectId: string, resourceId?: string) {
  const qc = useQueryClient()
  const { isAuthenticated } = useAuth()

  return useQuery<RevealSecretValueResponse>({
    queryKey: ["projects", projectId, "resources", resourceId, "secret", "value"],
    queryFn: async () => {
      const res = await revealSecretValue(projectId, resourceId as string)
      await qc.invalidateQueries({ queryKey: ["projects", projectId, "secrets"] })
      return res
    },
    enabled: isAuthenticated && !!projectId && resourceId !== undefined,
  })
}

export function useDisableSecret(projectId: string, secretId: string) {
  const qc = useQueryClient()

  return useMutation({
    mutationKey: ["projects", projectId, "secrets", secretId, "disable"],
    mutationFn: (versionNo: number) => disableSecret(projectId, secretId, versionNo),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["projects", projectId, "secrets", secretId] })
    },
  })
}

export function useRevealSecretVersionValue(
  projectId: string,
  secretId: string,
  versionNo: number,
) {
  return useMutation<RevealSecretValueResponse>({
    mutationFn: () => revealSecretVersion(projectId, secretId, versionNo),
  })
}

export function useUpdateSecretMetadata(projectId: string, secretId: string) {
  const qc = useQueryClient()
  const secretKey = ["projects", projectId, "secrets", secretId] as const

  return useMutation<SecretResponse, Error, UpdateSecretMetadataRequest>({
    mutationFn: (data: UpdateSecretMetadataRequest) => updateSecretMetadata(projectId, secretId, data),
    onSuccess: async (updated) => {
      await qc.cancelQueries({ queryKey: secretKey, exact: true })
      qc.setQueryData<SecretResponse>(secretKey, (current) => {
        if (!current) return current
        return { ...current, description: updated.description, updated_at: updated.updated_at }
      })
      void qc.invalidateQueries({ queryKey: ["projects", projectId, "secrets"] })
    },
  })
}

export function useSecretModels(projectId: string, secretId?: string) {
  const { isAuthenticated } = useAuth()

  return useQuery<LLMModelListResponse>({
    queryKey: ["projects", projectId, "secrets", secretId, "models"],
    queryFn: () => getSecretModels(projectId, secretId as string),
    enabled: isAuthenticated && !!projectId && !!secretId,
  })
}

export function useSetSecretModels(projectId: string, secretId: string) {
  const qc = useQueryClient()

  return useMutation({
    mutationFn: (models: string[]) => setSecretModels(projectId, secretId, models),
    onSuccess: () => {
      qc.invalidateQueries({
        queryKey: ["projects", projectId, "secrets", secretId, "models"],
      })
    },
  })
}

export interface ProjectLlmKey {
  id: string
  name: string
  description?: string
  preview: string
  models: LLMModel[]
  modelsPending: boolean
  createdAt: string
  updatedAt: string
}

export function useProjectLlmKeys(projectId: string) {
  const { isAuthenticated } = useAuth()
  const secretsQuery = useSecrets(projectId)
  const secrets = secretsQuery.data?.secrets ?? []
  // TODO: BACKEND_TODO: GET /projects/{id}/secrets does not include purpose or version digests.
  // Each secret is loaded so LLM keys can be recognized by versions[].digest.
  const detailQueries = useQueries({
    queries: secrets.map((secret) => ({
      queryKey: ["projects", projectId, "secrets", secret.public_id],
      queryFn: () => getSecret(projectId, secret.public_id),
      enabled: isAuthenticated && !!projectId,
    })),
  })
  const llmSecrets = detailQueries
    .map((query) => query.data)
    .filter((secret): secret is SecretResponse => Boolean(secret && isLlmKeySecret(secret)))
  const modelQueries = useQueries({
    queries: llmSecrets.map((secret) => ({
      queryKey: ["projects", projectId, "secrets", secret.public_id, "models"],
      queryFn: () => getSecretModels(projectId, secret.public_id),
      enabled: isAuthenticated && !!projectId,
    })),
  })
  const keys = useMemo<ProjectLlmKey[]>(() => {
    return llmSecrets
      .map((secret, index) => ({
        id: secret.public_id,
        name: secret.name,
        description: secret.description,
        preview: formatKeyDigestPreview(getCurrentLlmKeyDigest(secret)),
        models: modelQueries[index]?.data?.models ?? [],
        modelsPending: modelQueries[index]?.isPending ?? false,
        createdAt: secret.created_at,
        updatedAt: secret.updated_at,
      }))
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
  }, [llmSecrets, modelQueries])
  const detailsPending = secrets.length > 0 && detailQueries.some((query) => query.isPending)
  const isLoading = secretsQuery.isPending || detailsPending
  const detailsFailed = detailQueries.some((query) => query.isError)

  return {
    keys,
    isLoading,
    isError: secretsQuery.isError || (!isLoading && keys.length === 0 && detailsFailed),
    refetch: () => {
      void secretsQuery.refetch()
      for (const query of detailQueries) void query.refetch()
    },
  }
}

export function useProjectSecretCategories(
  projectId: string,
  secretIds: string[],
  enabled = true,
) {
  const { isAuthenticated } = useAuth()
  // TODO: BACKEND_TODO: GET /projects/{id}/secrets does not include purpose, version digests, or password_verifier.
  // Each secret is loaded so the list can be split into LLM keys, database passwords, and user secrets.
  const detailQueries = useQueries({
    queries: secretIds.map((secretId) => ({
      queryKey: ["projects", projectId, "secrets", secretId],
      queryFn: () => getSecret(projectId, secretId),
      enabled: isAuthenticated && enabled && !!projectId && !!secretId,
    })),
  })
  const categoryById = useMemo(() => {
    const categories = new Map<string, SecretCategory>()
    secretIds.forEach((secretId, index) => {
      const secret = detailQueries[index]?.data
      if (!secret) return
      categories.set(secretId, classifySecret(secret))
    })
    return categories
  }, [detailQueries, secretIds])
  // isLoading stays false for disabled queries; isPending does not.
  const isClassifying = enabled && secretIds.length > 0 && detailQueries.some((query) => query.isLoading)
  const hasError = detailQueries.some((query) => query.isError)
  const refetchFailed = () => {
    for (const query of detailQueries) {
      if (query.isError) void query.refetch()
    }
  }

  return { categoryById, isClassifying, hasError, refetchFailed }
}

export function useProjectTableCount(projectId: string) {
  const { data: dbData } = useDatabases(projectId)
  const databases = dbData?.dbis ?? []

  return useQuery({
    queryKey: ["projects", projectId, "tableCount"],
    queryFn: async () => {
      const results = await Promise.all(
        databases.map((db) => listTables(projectId, db.public_id)),
      )
      return results.reduce((sum, r) => sum + r.tables.length, 0)
    },
    enabled: databasesEnabled && databases.length > 0,
  })
}

export function useProjectMetricTimeseries(
  projectId: string,
  metric: string,
  resourceIds: string[],
) {
  const { isAuthenticated } = useAuth()

  return useQuery<ProjectMetricTimeseriesResult>({
    queryKey: ["projects", projectId, "observability", "timeseries", metric, resourceIds],
    queryFn: async () => {
      const perResourceSeries = await Promise.all(
        resourceIds.map(async (resourceId) => {
          try {
            return await getResourceMetricTimeseries(projectId, resourceId, metric)
          } catch {
            return null
          }
        }),
      )

      const aggregatedByTimestamp = new Map<string, number>()
      let unit = "bytes_per_second"
      const byResource: { resourceId: string; points: ObservabilityMetricPoint[] }[] = []

      for (let i = 0; i < perResourceSeries.length; i++) {
        const series = perResourceSeries[i]
        const resourceId = resourceIds[i]
        if (!resourceId) continue
        if (!series) continue
        unit = series.unit || unit

        if (series.points.length > 0) {
          byResource.push({
            resourceId,
            points: series.points,
          })
        }

        for (const point of series.points) {
          const current = aggregatedByTimestamp.get(point.timestamp) ?? 0
          aggregatedByTimestamp.set(point.timestamp, current + point.value)
        }
      }

      const points: ObservabilityMetricPoint[] = [...aggregatedByTimestamp.entries()]
          .sort(([left], [right]) => left.localeCompare(right))
          .map(([timestamp, value]) => ({ timestamp, value }))

      return { unit, points, byResource }
    },
    enabled: databasesEnabled && isAuthenticated && !!projectId && !!metric && resourceIds.length > 0,
  })
}

export function useProjectMetricsTimeseries(projectId: string, resourceIds: string[]) {
  const { isAuthenticated } = useAuth()

  return useQuery<ProjectMetricsTimeseries>({
    queryKey: ["projects", projectId, "observability", "timeseries", "all", resourceIds],
    queryFn: async () => {
      const byMetric = await Promise.all(
        PROJECT_TIMESERIES_METRICS.map(async (metric) => {
          const perResourceSeries = await Promise.all(
            resourceIds.map(async (resourceId) => {
              try {
                return await getResourceMetricTimeseries(projectId, resourceId, metric)
              } catch {
                return null
              }
            }),
          )

          const aggregatedByTimestamp = new Map<string, number>()
          let unit = "bytes_per_second"

          for (const series of perResourceSeries) {
            if (!series) continue
            unit = series.unit || unit

            for (const point of series.points) {
              const current = aggregatedByTimestamp.get(point.timestamp) ?? 0
              aggregatedByTimestamp.set(point.timestamp, current + point.value)
            }
          }

          const points: ObservabilityMetricPoint[] = [...aggregatedByTimestamp.entries()]
            .sort(([left], [right]) => left.localeCompare(right))
            .map(([timestamp, value]) => ({ timestamp, value }))

          return [metric, { unit, points }] as const
        }),
      )

      return Object.fromEntries(byMetric) as ProjectMetricsTimeseries
    },
    enabled: databasesEnabled && isAuthenticated && !!projectId && resourceIds.length > 0,
    staleTime: 1000 * 60 * 5, // 5 minutes
  })
}
