import { useMemo, useState, type FormEvent } from "react"
import { useSearchParams } from "react-router-dom"
import { useTranslation } from "react-i18next"
import { Plus } from "lucide-react"
import {
  Button,
  Card,
  CardContent,
  cn,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  TabsContent,
} from "@sb0rka/ui"
import { ApiError } from "@/lib/api-client"
import type { CreateSecretRequest } from "../api"
import { useProjectSecretCategories } from "../hooks"
import { parseSecretFilter, type SecretFilter } from "../secret-filters"
import type { SecretRow } from "./project-detail-tab-types"
import { SecretDetails } from "./secret-details"
import { SecretDetailsTable } from "./secret-details-table"
import { PageStagger, SlideIn } from "@/components/motion/page-entrance"
import { useToast } from "@sb0rka/ui"

interface SecretsTabProps {
  projectId: string
  secretRows: SecretRow[]
  isCreateSecretPending: boolean
  onCreateSecret: (data: CreateSecretRequest) => Promise<void>
}

export function SecretsTab({
  projectId,
  secretRows,
  isCreateSecretPending,
  onCreateSecret,
}: SecretsTabProps) {
  const { t } = useTranslation()
  const [searchParams, setSearchParams] = useSearchParams()
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false)
  const [newSecretName, setNewSecretName] = useState("")
  const [newSecretDescription, setNewSecretDescription] = useState("")
  const [newSecretValue, setNewSecretValue] = useState("")
  const {showSuccess, showError} = useToast()
  const openedSecretId = searchParams.get("secret")
  const activeFilter = parseSecretFilter(searchParams.get("type"))
  const isSecretsTabActive = searchParams.get("tab") === "secrets"
  const secretIds = useMemo(() => secretRows.map((row) => row.id), [secretRows])
  const { categoryById, isClassifying, hasError, refetchFailed } = useProjectSecretCategories(
    projectId,
    secretIds,
    isSecretsTabActive,
  )

  const openedSecret =
    openedSecretId !== null
      ? secretRows.find((secret) => secret.id === openedSecretId) ?? null
      : null

  function setSecretFilter(nextFilter: SecretFilter) {
    const next = new URLSearchParams(searchParams)
    next.set("tab", "secrets")
    if (nextFilter === "all") {
      next.delete("type")
    } else {
      next.set("type", nextFilter)
    }
    setSearchParams(next, { replace: true })
  }

  function setOpenedSecretId(secretId: string | null) {
    const next = new URLSearchParams(searchParams)
    next.set("tab", "secrets")
    if (secretId) {
      next.set("secret", secretId)
    } else {
      next.delete("secret")
    }
    setSearchParams(next)
  }

  function resetCreateSecretForm() {
    setNewSecretName("")
    setNewSecretDescription("")
    setNewSecretValue("")
  }

  function handleCreateDialogOpenChange(next: boolean) {
    if (!next) {
      resetCreateSecretForm()
    }
    setIsCreateDialogOpen(next)
  }

  async function handleCreateSecretSubmit(e: FormEvent) {
    e.preventDefault()
    if (!newSecretName.trim() || !newSecretValue.trim() || isCreateSecretPending) {
      return
    }


    try {
      await onCreateSecret({
        name: newSecretName.trim(),
        description: newSecretDescription.trim() || undefined,
        secret_value: newSecretValue,
        payload_kind: "text"
      })
      handleCreateDialogOpenChange(false)
      if (activeFilter === "llm" || activeFilter === "db") {
        setSecretFilter("user")
      }
      showSuccess(t("secrets.createSuccess"))
    } catch (error) {
      const message = error instanceof ApiError ? error.message : t("secrets.createError")
      showError(message)
    }
  }

  const filterCounts = useMemo(() => {
    if (isClassifying || hasError) {
      return { all: secretRows.length, llm: null, db: null, user: null }
    }
    const counts = { all: secretRows.length, llm: 0, db: 0, user: 0 }
    for (const row of secretRows) {
      const category = categoryById.get(row.id)
      if (category) counts[category] += 1
    }
    return counts
  }, [categoryById, hasError, isClassifying, secretRows])
  const filteredRows = useMemo(() => {
    if (activeFilter === "all") return secretRows
    return secretRows.filter((row) => categoryById.get(row.id) === activeFilter)
  }, [activeFilter, categoryById, secretRows])
  const isFilterLoading = activeFilter !== "all" && isClassifying && categoryById.size === 0
  const isFilterError = activeFilter !== "all" && !isFilterLoading && hasError
  const emptyMessage =
    secretRows.length > 0 && filteredRows.length === 0
      ? t("secrets.emptyFiltered")
      : t("secrets.empty")

  const isListView = !openedSecret

  return (
    <TabsContent
      value="secrets"
      className={cn(
        "flex flex-col gap-6 data-[state=inactive]:hidden",
        isListView &&
          "h-[calc(100dvh-14.25rem-env(safe-area-inset-top,0px)-max(env(safe-area-inset-bottom),0.75rem))] min-h-0 overflow-hidden md:h-[calc(100dvh-7.25rem)]",
      )}
    >
      <PageStagger
        className={cn(
          "flex flex-col gap-6",
          isListView && "min-h-0 flex-1 overflow-hidden",
        )}
      >
        {openedSecret ? null : (
          <SlideIn className="shrink-0 flex flex-col gap-1 max-md:sr-only">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-2xl font-semibold tracking-tight">{t("secrets.title")}</h2>
              <Button
                type="button"
                size="icon"
                className="size-9 shrink-0 rounded-xl max-md:hidden md:h-9 md:w-auto md:rounded-md md:px-4"
                onClick={() => setIsCreateDialogOpen(true)}
                aria-label={t("secrets.create")}
              >
                <Plus className="size-4 md:mr-2" aria-hidden />
                <span className="hidden md:inline">{t("secrets.create")}</span>
              </Button>
            </div>
            <p className="text-sm text-muted-foreground max-md:hidden">
              {t("secrets.description")}
            </p>
          </SlideIn>
        )}

        <SlideIn className={cn(isListView && "flex h-0 min-h-0 flex-1 flex-col")}>
          <Card
            className={cn(
              openedSecret
                ? "overflow-visible border-0 shadow-none"
                : "flex h-0 min-h-0 flex-1 flex-col overflow-hidden max-md:rounded-none max-md:border-0 max-md:bg-transparent max-md:shadow-none",
            )}
          >
            <CardContent className={cn("p-0", isListView && "flex h-0 min-h-0 flex-1 flex-col")}>
              {openedSecret ? (
                <SecretDetails
                  projectId={projectId}
                  secret={openedSecret}
                  onClose={() => setOpenedSecretId(null)}
                />
              ) : (
                <SecretDetailsTable
                  projectId={projectId}
                  rows={isFilterLoading ? [] : filteredRows}
                  emptyMessage={emptyMessage}
                  filter={activeFilter}
                  filterCounts={filterCounts}
                  isFilterLoading={isFilterLoading}
                  isFilterError={isFilterError}
                  onRetryFilter={refetchFailed}
                  onFilterChange={setSecretFilter}
                  onRowClick={(row) => setOpenedSecretId(row.id)}
                />
              )}
            </CardContent>
          </Card>
        </SlideIn>
      </PageStagger>

      {isListView ? (
        <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30 h-[calc(max(env(safe-area-inset-bottom),0.75rem)+9.375rem)] md:hidden">
          <div
            aria-hidden
            className="absolute inset-0"
            style={{
              backgroundImage:
                "linear-gradient(to top, var(--background) 0, var(--background) calc(100% - 2rem), transparent 100%)",
            }}
          />
          <Button
            type="button"
            className="pointer-events-auto absolute inset-x-3 bottom-[calc(max(env(safe-area-inset-bottom),0.75rem)+4.375rem)] h-12 rounded-xl px-3"
            onClick={() => setIsCreateDialogOpen(true)}
          >
            <Plus className="mr-2 size-4 shrink-0" aria-hidden />
            {t("secrets.create")}
          </Button>
        </div>
      ) : null}

      <Dialog open={isCreateDialogOpen} onOpenChange={handleCreateDialogOpenChange}>
        <DialogContent>
          <form onSubmit={handleCreateSecretSubmit} autoComplete="off">
            <DialogHeader>
              <DialogTitle>{t("secrets.create")}</DialogTitle>
              <DialogDescription>
                {t("secrets.createDescription")}
              </DialogDescription>
            </DialogHeader>

            <div className="flex flex-col gap-4 px-6 pb-6">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="new-secret-name">{t("common.labels.name")}</Label>
                <Input
                  id="new-secret-name"
                  name="secret-name"
                  autoComplete="off"
                  placeholder={t("secrets.nameExample")}
                  value={newSecretName}
                  onChange={(e) => setNewSecretName(e.target.value)}
                  autoFocus
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="new-secret-description">{t("common.labels.description")}</Label>
                <Input
                  id="new-secret-description"
                  name="secret-description"
                  autoComplete="off"
                  placeholder={t("secrets.descriptionPlaceholder")}
                  value={newSecretDescription}
                  onChange={(e) => setNewSecretDescription(e.target.value)}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="new-secret-value">{t("secrets.valueLabel")}</Label>
                <Input
                  id="new-secret-value"
                  name="secret-value"
                  type="text"
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="off"
                  spellCheck={false}
                  data-lpignore="true"
                  data-1p-ignore="true"
                  data-form-type="other"
                  placeholder={t("secrets.valuePlaceholder")}
                  value={newSecretValue}
                  onChange={(e) => setNewSecretValue(e.target.value)}
                />
              </div>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => handleCreateDialogOpenChange(false)}
                disabled={isCreateSecretPending}
              >
                {t("common.actions.cancel")}
              </Button>
              <Button
                type="submit"
                disabled={
                  !newSecretName.trim() || !newSecretValue.trim() || isCreateSecretPending
                }
              >
                {isCreateSecretPending ? t("common.creating") : t("secrets.create")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </TabsContent>
  )
}
