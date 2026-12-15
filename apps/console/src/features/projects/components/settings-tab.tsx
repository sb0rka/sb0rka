import { useEffect, useState } from "react"
import { Layers } from "lucide-react"
import { useNavigate } from "react-router-dom"
import { useTranslation } from "react-i18next"
import {
  Button,
  Card,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  Input,
  Label,
  TabsContent,
} from "@sb0rka/ui"
import { useConfirmDialog } from "@/components/confirm-dialog-provider"
import { useToast } from "@sb0rka/ui"
import { ApiError } from "@/lib/api-client"
import { useDeactivateProject, useUpdateProject } from "../hooks"
import { PageStagger, SlideIn } from "@/components/motion/page-entrance"

interface ProjectSettingsProps {
  projectId: string
  projectName: string
  projectDescription: string
  createdAt?: string
}


function getErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiError) return error.message || fallback
  if (error instanceof Error) return error.message || fallback
  return fallback
}

function normalizeDescription(value: string): string {
  return value.trim()
}

export function ProjectSettings({
  projectId,
  projectName,
  projectDescription,
}: ProjectSettingsProps) {
  const { t } = useTranslation()
  const confirm = useConfirmDialog()
  const { showSuccess, showError } = useToast()
  const navigate = useNavigate()
  const deactivateProject = useDeactivateProject()
  const updateProject = useUpdateProject()

  const [name, setName] = useState(projectName)
  const [description, setDescription] = useState(projectDescription)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  useEffect(() => {
    setName(projectName)
    setDescription(projectDescription)
  }, [projectName, projectDescription])

  const trimmedName = name.trim()
  const trimmedDesc = normalizeDescription(description)
  const baselineDesc = normalizeDescription(projectDescription)
  const hasChanges =
    trimmedName !== projectName.trim() || trimmedDesc !== baselineDesc
  const canSave =
    trimmedName.length > 0 && hasChanges && !updateProject.isPending

  async function handleSave() {
    if (!projectId || !canSave) return

    const payload: { name?: string; description?: string } = {}
    if (trimmedName !== projectName.trim()) payload.name = trimmedName
    if (trimmedDesc !== baselineDesc) payload.description = trimmedDesc

    try {
      await updateProject.mutateAsync({ id: projectId, ...payload })
      showSuccess(t("common.messages.changesSaved"))
    } catch (error) {
      showError(getErrorMessage(error, t("projects.settings.saveError")))
    }
  }

  async function handleDeleteProject() {
    if (!projectId || deactivateProject.isPending) return

    const confirmation = projectName.trim().replace(/\s+/g, " ") || projectId
    const confirmed = await confirm({
      title: t("projects.settings.deleteTitle"),
      description: t("projects.settings.deleteDescription"),
      infoNode: (
        <div className="flex flex-col items-center gap-3 px-6">
          <Layers className="h-8 w-8 shrink-0" id="icon" />
          <Label htmlFor="icon" className="text-lg">{confirmation}</Label>
          <p>{t("projects.settings.typeNameToConfirm")}</p>
        </div>
      ),
      strongConfirmValue: confirmation,
      confirmText: t("common.actions.delete"),
      cancelText: t("common.actions.cancel"),
      confirmVariant: "destructive",
    })
    if (!confirmed) return

    setDeleteError(null)
    try {
      await deactivateProject.mutateAsync(projectId)
      showSuccess(t("projects.settings.deleted"))
      navigate("/projects")
    } catch (error) {
      setDeleteError(getErrorMessage(error, t("projects.settings.deleteError")))
    }
  }

  const cardTitleClass =
    "text-xl font-semibold leading-5 tracking-tight text-card-foreground"

  return (
    <PageStagger className="flex flex-col gap-6">
      <SlideIn>
        <h2 className="text-2xl font-semibold tracking-tight text-foreground">
          {t("projects.settings.title")}
        </h2>
      </SlideIn>

      <div className="flex flex-col gap-6">
        <SlideIn>
        <Card className="overflow-hidden shadow-sm">
          <CardHeader className="gap-1.5">
            <CardTitle className={cardTitleClass}>
              {t("projects.settings.editSectionTitle")}
            </CardTitle>
            <CardDescription className="text-sm leading-5">
              {t("projects.settings.editSectionDescription")}
            </CardDescription>
          </CardHeader>
          <div className="flex flex-col gap-4 border-b border-border px-6 pb-6">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="project-settings-name">{t("common.labels.name")}</Label>
              <Input
                id="project-settings-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                autoComplete="off"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="project-settings-description">
                {t("common.labels.description")}
              </Label>
              <Input
                id="project-settings-description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                autoComplete="off"
              />
            </div>
          </div>
          <CardFooter className="flex flex-col items-start gap-2 pt-6">
            <Button
              type="button"
              onClick={() => void handleSave()}
              disabled={!canSave}
            >
              {updateProject.isPending ? t("common.saving") : t("common.actions.saveChanges")}
            </Button>
          </CardFooter>
        </Card>
        </SlideIn>

        <SlideIn>
        <Card className="overflow-hidden shadow-sm">
          <CardHeader className="gap-1.5 border-b border-border">
            <CardTitle className={cardTitleClass}>{t("projects.settings.dangerTitle")}</CardTitle>
            <CardDescription className="text-sm leading-5">
              {t("projects.settings.dangerDescription")}
            </CardDescription>
          </CardHeader>
          <CardFooter className="flex flex-col items-start gap-2 pt-6">
            <Button
              variant="delete"
              type="button"
              onClick={() => void handleDeleteProject()}
              disabled={deactivateProject.isPending}
            >
              {deactivateProject.isPending
                ? t("common.deleting")
                : t("projects.settings.deleteButton")}
            </Button>
            {deleteError ? (
              <p className="text-sm text-destructive" role="alert">
                {deleteError}
              </p>
            ) : null}
          </CardFooter>
        </Card>
        </SlideIn>
      </div>
    </PageStagger>
  )
}

interface SettingsTabProps {
  projectId: string
  projectName: string
  projectDescription: string
  createdAt?: string
}

export function SettingsTab({
  projectId,
  projectName,
  projectDescription,
}: SettingsTabProps) {
  return (
    <TabsContent value="settings" className="data-[state=inactive]:hidden">
      <ProjectSettings
        projectId={projectId}
        projectName={projectName}
        projectDescription={projectDescription}
      />
    </TabsContent>
  )
}
