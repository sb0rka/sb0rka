import { useState, type FormEvent } from "react"
import { useTranslation } from "react-i18next"
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Label,
  useToast,
} from "@sb0rka/ui"
import type { AssignableProjectRole } from "@/features/projects/api"
import { useAddProjectMember } from "@/features/projects/hooks"
import { addProjectMemberErrorKey } from "@/features/projects/project-member-error"
import { OptionMenu } from "./components"

export interface GrantableProject {
  id: string
  name: string
  roles: AssignableProjectRole[]
}

export function GrantProjectAccessDialog({
  subjectId,
  memberName,
  projects,
  close,
}: {
  subjectId: string
  memberName: string
  projects: GrantableProject[]
  close: () => void
}) {
  const { t } = useTranslation()
  const { showSuccess } = useToast()
  const [projectId, setProjectId] = useState(projects.length === 1 ? projects[0].id : "")
  const [role, setRole] = useState<AssignableProjectRole>("viewer")
  const add = useAddProjectMember()
  const project = projects.find(({ id }) => id === projectId)
  const roles = project?.roles ?? []
  const canSubmit = roles.includes(role) && !add.isPending

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!project || !canSubmit) return
    add.mutate({ projectId: project.id, subjectId, role }, {
      onSuccess: () => {
        showSuccess(t("organizations.projectAccess.granted", { name: memberName, project: project.name }))
        close()
      },
    })
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !add.isPending) close() }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("organizations.projectAccess.grant")}</DialogTitle>
          <DialogDescription>{t("organizations.projectAccess.description", { name: memberName })}</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={submit}>
          <div className="space-y-4 px-6">
            <div className="space-y-1.5">
              <Label htmlFor="grant-access-project">{t("projects.fallbackProject")}</Label>
              <OptionMenu
                id="grant-access-project"
                label={t("projects.fallbackProject")}
                value={project?.id ?? ""}
                options={projects.map(({ id, name }) => ({ value: id, label: name }))}
                placeholder={t(projects.length > 0
                  ? "organizations.projectAccess.chooseProject"
                  : "organizations.projectAccess.noProjects")}
                disabled={add.isPending || projects.length === 0}
                onChange={(value) => {
                  setProjectId(value)
                  setRole("viewer")
                  add.reset()
                }}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="grant-access-role">{t("organizations.projectAccess.role")}</Label>
              <OptionMenu<AssignableProjectRole>
                id="grant-access-role"
                label={t("organizations.projectAccess.role")}
                value={project && roles.includes(role) ? role : ""}
                options={roles.map((value) => ({ value, label: t(`projects.members.roles.${value}`) }))}
                placeholder={t("organizations.members.chooseRole")}
                disabled={add.isPending || !project}
                onChange={setRole}
              />
            </div>
            {add.isError && (
              <p className="text-sm text-destructive" role="alert">{t(addProjectMemberErrorKey(add.error))}</p>
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={add.isPending} onClick={close}>
              {t("common.actions.cancel")}
            </Button>
            <Button type="submit" disabled={!canSubmit} aria-busy={add.isPending}>
              {t(add.isPending ? "common.saving" : "organizations.projectAccess.grant")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
