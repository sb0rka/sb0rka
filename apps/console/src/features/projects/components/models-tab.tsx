import { useMemo, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { Link, useSearchParams } from "react-router-dom"
import { useTranslation } from "react-i18next"
import { KeyRound, Plus } from "lucide-react"
import {
  Button,
  Card,
  CardContent,
  cn,
  TabsContent,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@sb0rka/ui"
import { PageStagger, SlideIn } from "@/components/motion/page-entrance"
import {
  ASSEMBLY_MIN_VISIBLE_MS,
  AssemblingLoader,
  useMinimumVisible,
} from "@/features/subscription/components/assembling"
import { activeModelsQuery } from "../api"
import { secretsListHref } from "../secret-filters"
import { CreateLlmKeyDialog } from "./create-llm-key-dialog"
import { LlmKeyDetails } from "./llm-key-details"
import { ModelsTable } from "./models-table"

function modelsSearchParams(
  current: URLSearchParams,
  view: { key?: string },
) {
  const next = new URLSearchParams(current)
  next.set("tab", "models")
  next.delete("mode")
  if (view.key) next.set("key", view.key)
  else next.delete("key")
  return next
}

function ModelsToolbar({
  projectId,
  canCreate,
  showCount,
  selectedCount,
  showDisabledHint,
  onAdd,
}: {
  projectId: string
  canCreate: boolean
  showCount: boolean
  selectedCount: number
  showDisabledHint: boolean
  onAdd: () => void
}) {
  const { t } = useTranslation()
  const addKeyButton = (
    <Button type="button" disabled={!canCreate} onClick={onAdd}>
      <Plus className="mr-2 size-4" aria-hidden />
      <span>{t("models.keys.add")}</span>
      {showCount ? (
        <span className="ml-2 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-primary-foreground px-1.5 font-mono text-[11px] font-medium leading-none tabular-nums text-primary">
          {selectedCount}
        </span>
      ) : null}
    </Button>
  )

  return (
    <div className="flex shrink-0 flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0">
        <h2 className="text-2xl font-semibold tracking-tight">{t("tabs.models")}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{t("models.createViewDescription")}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2 self-start">
        <Button variant="outline" asChild>
          <Link to={secretsListHref(projectId, "llm")}>
            <KeyRound className="mr-2 size-4" aria-hidden />
            {t("models.keys.title")}
          </Link>
        </Button>
        {showDisabledHint ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <span className="inline-flex" tabIndex={0}>
                {addKeyButton}
              </span>
            </TooltipTrigger>
            <TooltipContent>{t("models.createDisabledHint")}</TooltipContent>
          </Tooltip>
        ) : addKeyButton}
      </div>
    </div>
  )
}

// Mounted only while the models panel is present, so the minimum-visible
// clock starts with the loader instead of while another tab is showing.
function ModelsCatalog({ projectId }: { projectId: string }) {
  const [searchParams, setSearchParams] = useSearchParams()
  const query = useQuery(activeModelsQuery)
  const showAssembling = useMinimumVisible(query.isPending, ASSEMBLY_MIN_VISIBLE_MS)
  const [selectedIds, setSelectedIds] = useState<Set<string> | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)
  const models = useMemo(() => query.data?.models ?? [], [query.data])
  const effectiveSelectedIds = useMemo(() => {
    if (selectedIds !== null) return selectedIds
    return new Set(models.map((model) => model.id))
  }, [models, selectedIds])
  const selectedModels = useMemo(
    () => models.filter((model) => effectiveSelectedIds.has(model.id)),
    [models, effectiveSelectedIds],
  )
  const canCreate = !showAssembling && selectedModels.length > 0
  const showCount = !showAssembling && models.length > 0
  const showDisabledHint = !canCreate && showCount

  function openCreatedSecret(id: string) {
    setDialogOpen(false)
    setSelectedIds(null)
    const next = new URLSearchParams(searchParams)
    next.set("tab", "secrets")
    next.set("secret", id)
    next.delete("key")
    setSearchParams(next)
  }

  const toolbar = (
    <ModelsToolbar
      projectId={projectId}
      canCreate={canCreate}
      showCount={showCount}
      selectedCount={selectedModels.length}
      showDisabledHint={showDisabledHint}
      onAdd={() => setDialogOpen(true)}
    />
  )

  if (showAssembling) {
    return (
      <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-hidden">
        {toolbar}
        <AssemblingLoader className="min-h-0 flex-1 py-0" />
      </div>
    )
  }

  return (
    <>
      <PageStagger className="flex min-h-0 flex-1 flex-col gap-6 overflow-hidden">
        <SlideIn>{toolbar}</SlideIn>
        <SlideIn className="flex h-0 min-h-0 flex-1 flex-col">
          <Card className="flex h-0 min-h-0 flex-1 flex-col overflow-hidden">
            <CardContent className="flex h-0 min-h-0 flex-1 flex-col p-0">
              <ModelsTable
                models={models}
                isError={query.isError && !query.data}
                onRetry={() => { void query.refetch() }}
                selection={{ selectedIds: effectiveSelectedIds, onChange: setSelectedIds }}
                filterable
                searchable
                layout="fill"
              />
            </CardContent>
          </Card>
        </SlideIn>
      </PageStagger>
      <CreateLlmKeyDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        projectId={projectId}
        models={selectedModels}
        onDone={openCreatedSecret}
      />
    </>
  )
}

export function ModelsTab({ projectId }: { projectId: string }) {
  const [searchParams, setSearchParams] = useSearchParams()
  const keyId = searchParams.get("key")?.trim() || null

  function openOverview() {
    setSearchParams(modelsSearchParams(searchParams, {}))
  }

  return (
    <TabsContent
      value="models"
      className={cn(
        "flex flex-col gap-6 data-[state=inactive]:hidden",
        !keyId &&
          "h-[calc(100dvh-11rem-env(safe-area-inset-top,0px)-env(safe-area-inset-bottom,0px))] min-h-0 overflow-hidden md:h-[calc(100dvh-7.25rem)]",
      )}
    >
      {keyId ? (
        <LlmKeyDetails projectId={projectId} keyId={keyId} onClose={openOverview} />
      ) : (
        <ModelsCatalog projectId={projectId} />
      )}
    </TabsContent>
  )
}
