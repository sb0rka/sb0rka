import {
  useMemo,
  useState,
  useSyncExternalStore,
} from "react"
import { Navigate, useNavigate, useParams, useSearchParams } from "react-router-dom"
import { useTranslation } from "react-i18next"
import { Tabs } from "@sb0rka/ui"
import { ApiError } from "@/lib/api-client"
import {
  useProject,
  useDatabases,
  useSecrets,
  useCreateSecret,
  useCreateDatabase,
  useAttachResourceTag,
  useResources,
  useProjectMetricsTimeseries,
  useDatabaseStatusToasts,
} from "./hooks"
import {
  DataExplorerTab,
  DatabasesTab,
  OverviewTab,
  ModelsTab,
  type SecretRow,
  SecretsTab,
  SettingsTab,
  type DraftTag,
  type CreateDatabaseFormState,
  type CreateDatabaseFormActions,
} from "./components/project-detail-tabs"
import { MembersTab } from "./components/members-tab"
import type { CreateSecretRequest, DatabaseResponse } from "./api"
import { parseDraftTag } from "./parse-draft-tag"
import { PageStagger } from "@/components/motion/page-entrance"
import { databasesEnabled } from "@/features/system/info"
import { isProjectTab, isProjectTabLocked, resolveProjectTab, type ProjectTab } from "./project-tabs"
import { useToast } from "@sb0rka/ui"

function useMdUp() {
  return useSyncExternalStore(
    (onStoreChange) => {
      const mediaQueryList = window.matchMedia("(min-width: 768px)")
      mediaQueryList.addEventListener("change", onStoreChange)
      return () => mediaQueryList.removeEventListener("change", onStoreChange)
    },
    () => window.matchMedia("(min-width: 768px)").matches,
    () => false,
  )
}

export function ProjectDetailPage() {
  const { t } = useTranslation()
  const { id = "" } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const isMdUp = useMdUp()
  const [searchParams, setSearchParams] = useSearchParams()
  const tabParam = searchParams.get("tab")
  const activeTab: ProjectTab = resolveProjectTab(tabParam)

  const { data: project, isLoading } = useProject(id)
  const { data: dbData } = useDatabases(id)
  const { data: secretsData } = useSecrets(id)
  const { data: resourcesData } = useResources(id)
  const metricResourceIds = useMemo(
    () => (dbData?.dbis ?? []).map((database) => String(database.public_id)),
    [dbData?.dbis],
  )
  const { data: metricsTimeseries } = useProjectMetricsTimeseries(id, metricResourceIds)
  const createDatabase = useCreateDatabase(id)
  const createSecret = useCreateSecret(id)
  const attachResourceTag = useAttachResourceTag(id)
  const [newDatabaseName, setNewDatabaseName] = useState("")
  const [newDatabaseDescription, setNewDatabaseDescription] = useState("")
  const [newTagInput, setNewTagInput] = useState("")
  const [draftTags, setDraftTags] = useState<DraftTag[]>([])
  const { showSuccess, showError, showWarning } = useToast()

  const dbCount = dbData?.dbis.length ?? 0
  const secretCount = secretsData?.secrets.length ?? 0
  const databases: DatabaseResponse[] = dbData?.dbis ?? []
  const resourceTimestampsById = useMemo(
    () =>
      Object.fromEntries(
        (resourcesData?.resources ?? []).map((resource) => [
          resource.public_id,
          {
            createdAt: resource.created_at,
            updatedAt: resource.updated_at,
          },
        ]),
      ),
    [resourcesData?.resources],
  )
  const secretRows: SecretRow[] = useMemo(
    () =>
      (secretsData?.secrets ?? []).map((secret) => ({
        id: secret.public_id,
        name: secret.name,
        description: secret.description,
        tablesCount: "—",
        columnsCount: "—",
        currentVersionNo: secret.current_version_no,
        createdAt: secret.created_at,
        updatedAt: secret.updated_at,
      })),
    [secretsData?.secrets],
  )

  useDatabaseStatusToasts(id, databases)

  function openDatabaseDetails(resourceId: string) {
    navigate(`/projects/${id}/databases/${resourceId}`)
  }

  function resetCreateDatabaseForm() {
    setNewDatabaseName("")
    setNewDatabaseDescription("")
    setDraftTags([])
    setNewTagInput("")
  }

  function addDraftTag(raw?: string) {
    const source = (raw ?? newTagInput).trim()
    const parsed = parseDraftTag(source)
    if (!parsed) {
      showError(t("common.messages.tagFormat"))
      return
    }

    const duplicate = draftTags.some(
      (tag) => tag.tag_key === parsed.tag_key && tag.tag_value === parsed.tag_value,
    )
    if (!duplicate) {
      setDraftTags((prev) => [...prev, parsed])
    }
    setNewTagInput("")
  }

  async function handleCreateDatabase() {
    if (!newDatabaseName.trim() || createDatabase.isPending) return

    try {
      const created = await createDatabase.mutateAsync({
        name: newDatabaseName.trim(),
        description: newDatabaseDescription.trim() || undefined,
      })

      if (draftTags.length > 0) {
        try {
          await Promise.all(
            draftTags.map((tag) =>
              attachResourceTag.mutateAsync({
                resourceId: created.dbi.public_id,
                data: tag,
              }),
            ),
          )
        } catch {
          showWarning(t("databases.createdPartial"))
          resetCreateDatabaseForm()
          return
        }
      }

      showSuccess(t("databases.creatingToast", { name: newDatabaseName.trim() }))
      resetCreateDatabaseForm()
    } catch (error) {
      const message =
        error instanceof ApiError ? error.message : t("databases.createError", { name: newDatabaseName.trim() })
      showError(message)
    }
  }

  async function handleCreateSecret(data: CreateSecretRequest) {
    await createSecret.mutateAsync(data)
  }

  const createDatabaseForm: CreateDatabaseFormState = {
    newDatabaseName,
    newDatabaseDescription,
    newTagInput,
    draftTags,
    isCreatePending: createDatabase.isPending,
  }

  const createDatabaseActions: CreateDatabaseFormActions = {
    onSubmitCreateDatabase: handleCreateDatabase,
    onAddDraftTag: addDraftTag,
    onNewDatabaseNameChange: setNewDatabaseName,
    onNewDatabaseDescriptionChange: setNewDatabaseDescription,
    onNewTagInputChange: setNewTagInput,
  }

  if (isProjectTab(tabParam) && isProjectTabLocked(tabParam)) {
    return <Navigate to={`/projects/${id}?tab=overview`} replace />
  }

  if (isLoading) {
    return (
      <div className="flex flex-1 items-center justify-center min-h-[500px]">
        <p className="text-sm text-muted-foreground">{t("common.loading")}</p>
      </div>
    )
  }

  if (!project) {
    return (
      <div className="flex flex-1 items-center justify-center min-h-[500px]">
        <p className="text-sm text-muted-foreground">{t("projects.notFound")}</p>
      </div>
    )
  }

  return (
    <PageStagger className="flex flex-col gap-6">
      <Tabs
        value={activeTab}
        onValueChange={(value) => {
          if (isProjectTab(value) && isProjectTabLocked(value)) return
          setSearchParams({ tab: value })
        }}
      >

        <OverviewTab
          projectId={id}
          isActive={activeTab === "overview"}
          dbCount={dbCount}
          secretCount={secretCount}
          showDatabases={databasesEnabled}
          metricsTimeseries={databasesEnabled ? metricsTimeseries : undefined}
          onOpenDatabases={
            databasesEnabled ? () => setSearchParams({ tab: "databases" }) : undefined
          }
          onOpenSecrets={() => setSearchParams({ tab: "secrets" })}
          onOpenMetricDetail={
            databasesEnabled && isMdUp
              ? (metric) => navigate(`/projects/${id}/metrics/${metric}`)
              : undefined
          }
        />
        <ModelsTab key={`models-${id}`} projectId={id} />
        {databasesEnabled && (
          <DatabasesTab
            projectId={id}
            databases={databases}
            resourceTimestampsById={resourceTimestampsById}
            createForm={createDatabaseForm}
            createActions={createDatabaseActions}
            onOpenDatabaseDetails={openDatabaseDetails}
          />
        )}
        {databasesEnabled && <DataExplorerTab />}
        <SecretsTab
          projectId={id}
          secretRows={secretRows}
          isCreateSecretPending={createSecret.isPending}
          onCreateSecret={handleCreateSecret}
        />
        <MembersTab key={`members-${id}`} project={project} />
        <SettingsTab
          projectId={id}
          projectName={project.name}
          projectDescription={project.description ?? ""}
        />
      </Tabs>
    </PageStagger>
  )
}
