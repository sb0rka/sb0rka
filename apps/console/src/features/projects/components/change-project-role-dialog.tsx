import { useState, type FormEvent } from "react"
import { useTranslation } from "react-i18next"
import { Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, Label } from "@sb0rka/ui"
import { OptionMenu } from "@/features/organizations/components"
import type { AssignableProjectRole, ProjectMember } from "../api"
import { projectMemberErrorKey } from "../project-member-error"

export function ChangeProjectRoleDialog({
  name,
  projectName,
  currentRole,
  roles,
  busy,
  error,
  returnFocusTo,
  close,
  save,
}: {
  name: string
  projectName: string
  currentRole: ProjectMember["role"]
  roles: AssignableProjectRole[]
  busy: boolean
  error: Error | null
  returnFocusTo?: HTMLElement | (() => HTMLElement | undefined)
  close: () => void
  save: (role: AssignableProjectRole) => void
}) {
  const { t } = useTranslation()
  const [role, setRole] = useState<AssignableProjectRole | "">(
    roles.find((value) => value === currentRole) ?? "",
  )
  const canSubmit = role !== "" && roles.includes(role) && role !== currentRole && !busy

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (canSubmit) save(role)
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !busy) close() }}>
      <DialogContent onCloseAutoFocus={(event) => {
        const target = typeof returnFocusTo === "function" ? returnFocusTo() : returnFocusTo
        if (target?.isConnected) {
          event.preventDefault()
          target.focus()
        }
      }}>
        <DialogHeader>
          <DialogTitle>{t("organizations.members.changeRole")}</DialogTitle>
          <DialogDescription>{t("projects.members.changeRoleDescription", { name, project: projectName })}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-4 px-6">
            <div className="space-y-1.5">
              <Label htmlFor="project-member-role">{t("projects.members.role")}</Label>
              <OptionMenu<AssignableProjectRole>
                id="project-member-role"
                label={t("projects.members.role")}
                value={role}
                options={roles.map((value) => ({
                  value,
                  label: t(`projects.members.roles.${value}`),
                }))}
                placeholder={t("organizations.members.chooseRole")}
                disabled={busy}
                onChange={setRole}
              />
            </div>
            {error && <p className="text-sm text-destructive" role="alert">{t(projectMemberErrorKey(error))}</p>}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={close}>
              {t("common.actions.cancel")}
            </Button>
            <Button type="submit" disabled={!canSubmit} aria-busy={busy}>
              {t(busy ? "common.saving" : "common.actions.saveChanges")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
