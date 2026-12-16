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

type ModelsActionsProps = {
  projectId: string
  canCreate: boolean
  showCount: boolean
  selectedCount: number
  showDisabledHint: boolean
  onAdd: () => void
}

function CreateKeyButton({
  canCreate,
  showCount,
  selectedCount,
  onAdd,
  className,
}: Omit<ModelsActionsProps, "projectId" | "showDisabledHint"> & { className?: string }) {
  const { t } = useTranslation()
  return (
    <Button type="button" disabled={!canCreate} onClick={onAdd} className={className}>
      <Plus className="mr-2 size-4 shrink-0" aria-hidden />
      <span className="min-w-0 truncate">{t("models.keys.add")}</span>
      {showCount ? (
        <span className="ml-2 inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-primary-foreground px-1.5 font-mono text-[11px] font-medium leading-none tabular-nums text-primary">
          {selectedCount}
        </span>
      ) : null}
    </Button>
  )
}

function CreateKeyControl({
  canCreate,
  showCount,
  selectedCount,
  showDisabledHint,
  onAdd,
  className,
  buttonClassName,
}: Omit<ModelsActionsProps, "projectId"> & { className?: string; buttonClassName?: string }) {
  const { t } = useTranslation()
  const button = (
    <CreateKeyButton
      canCreate={canCreate}
      showCount={showCount}
      selectedCount={selectedCount}
      onAdd={onAdd}
      className={buttonClassName}
    />
  )
  if (!showDisabledHint) return <div className={className}>{button}</div>
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className={cn("inline-flex", className)} tabIndex={0}>
          {button}
        </span>
      </TooltipTrigger>
      <TooltipContent>{t("models.createDisabledHint")}</TooltipContent>
    </Tooltip>
  )
}

function ModelsToolbar({ projectId, ...actions }: ModelsActionsProps) {
  const { t } = useTranslation()

  return (
    <>
      {/* On the phone the header already names this place. */}
      <h2 className="sr-only md:hidden">{t("tabs.models")}</h2>
      <SlideIn className="hidden shrink-0 gap-3 sm:flex-row sm:items-start sm:justify-between md:flex">
        <div className="min-w-0">
          <h2 className="text-2xl font-semibold tracking-tight">{t("tabs.models")}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{t("models.createViewDescription")}</p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2 self-start">
          <Button variant="outline" asChild>
            <Link to={secretsListHref(projectId, "llm")}>
              <KeyRound className="mr-2 size-4" aria-hidden />
              {t("models.keys.title")}
            </Link>
          </Button>
          <CreateKeyControl {...actions} />
        </div>
      </SlideIn>
    </>
  )
}

// 4.375rem is the tab pill's border box (62px) plus 8px, so the row shares
// the pill's outer edges and clears it by that gap. The wash stays opaque
// through the whole stack and only fades above the buttons.
function ModelsMobileActionBar({ projectId, ...actions }: ModelsActionsProps) {
  const { t } = useTranslation()
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30 h-[calc(max(env(safe-area-inset-bottom),0.75rem)+9.375rem)] md:hidden">
      <div
        aria-hidden
        className="absolute inset-0"
        style={{
          backgroundImage:
            "linear-gradient(to top, var(--background) 0, var(--background) calc(100% - 2rem), transparent 100%)",
        }}
      />
      <div className="pointer-events-auto absolute inset-x-3 bottom-[calc(max(env(safe-area-inset-bottom),0.75rem)+4.375rem)] flex items-center gap-2">
        <Button variant="outline" className="h-12 w-12 shrink-0 rounded-xl px-0 min-[360px]:w-auto min-[360px]:px-3" asChild>
          <Link to={secretsListHref(projectId, "llm")} aria-label={t("models.keys.title")}>
            <KeyRound className="size-4" aria-hidden />
            <span className="max-[359px]:sr-only min-[360px]:ml-2">{t("models.keys.title")}</span>
          </Link>
        </Button>
        <CreateKeyControl
          {...actions}
          className="min-w-0 flex-1"
          buttonClassName="h-12 w-full rounded-xl px-3"
        />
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

  const actions = {
    projectId,
    canCreate,
    showCount,
    selectedCount: selectedModels.length,
    showDisabledHint,
    onAdd: () => setDialogOpen(true),
  }
  const toolbar = <ModelsToolbar {...actions} />
  const mobileActionBar = <ModelsMobileActionBar {...actions} />

  if (showAssembling) {
    return (
      <>
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-hidden md:gap-6">
          {toolbar}
          <AssemblingLoader className="min-h-0 flex-1 py-0" />
        </div>
        {mobileActionBar}
      </>
    )
  }

  return (
    <>
      <PageStagger className="flex min-h-0 flex-1 flex-col gap-4 overflow-hidden md:gap-6">
        {toolbar}
        <SlideIn className="flex h-0 min-h-0 flex-1 flex-col">
          <Card className="flex h-0 min-h-0 flex-1 flex-col overflow-hidden rounded-none border-0 bg-transparent shadow-none md:rounded-lg md:border md:bg-card md:shadow-sm">
            <CardContent className="flex h-0 min-h-0 flex-1 flex-col p-0">
              <ModelsTable
                models={models}
                isError={query.isError && !query.data}
                onRetry={() => { void query.refetch() }}
                selection={{ selectedIds: effectiveSelectedIds, onChange: setSelectedIds }}
                filterable
                pageSearch
                layout="fill"
                flush
              />
            </CardContent>
          </Card>
        </SlideIn>
      </PageStagger>
      {mobileActionBar}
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
        "mx-auto flex w-full min-w-0 max-w-[1280px] flex-col gap-6 data-[state=inactive]:hidden",
        // 11rem cleared the header and the tab pill. The extra 3.25rem is how
        // far the action bar hangs into that box; max(safe-area, 0.75rem)
        // matches the pill's bottom offset.
        !keyId &&
          "h-[calc(100dvh-14.25rem-env(safe-area-inset-top,0px)-max(env(safe-area-inset-bottom),0.75rem))] min-h-0 overflow-hidden md:h-[calc(100dvh-7.25rem)]",
      )}
    >
      {keyId ? (
        <LlmKeyDetails key={keyId} projectId={projectId} keyId={keyId} onClose={openOverview} />
      ) : (
        <ModelsCatalog projectId={projectId} />
      )}
    </TabsContent>
  )
}
