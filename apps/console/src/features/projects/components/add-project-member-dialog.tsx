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
  Input,
  Label,
  useToast,
} from "@sb0rka/ui"
import type { OrganizationMember } from "@/features/organizations/api"
import { OptionMenu } from "@/features/organizations/components"
import type { AssignableProjectRole } from "../api"
import { useAddProjectMember } from "../hooks"
import { addProjectMemberErrorKey } from "../project-member-error"

export function AddProjectMemberDialog({
  projectId,
  candidates,
  roles,
  close,
}: {
  projectId: string
  candidates: OrganizationMember[]
  roles: AssignableProjectRole[]
  close: () => void
}) {
  const { t } = useTranslation()
  const { showSuccess } = useToast()
  const [search, setSearch] = useState("")
  const [subjectId, setSubjectId] = useState("")
  const [role, setRole] = useState<AssignableProjectRole>("viewer")
  const add = useAddProjectMember()
  const term = search.trim().toLocaleLowerCase()
  const matches = candidates.filter(({ username, email }) =>
    !term || [username, email].some((value) => value?.toLocaleLowerCase().includes(term)),
  )
  const canSubmit =
    matches.some((member) => member.user_id === subjectId) && roles.includes(role) && !add.isPending

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!canSubmit) return
    add.mutate({ projectId, subjectId, role }, {
      onSuccess: () => {
        showSuccess(t("projects.members.added"))
        close()
      },
    })
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !add.isPending) close() }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("projects.members.add")}</DialogTitle>
          <DialogDescription>{t("projects.members.addDescription")}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-4 px-6">
            <div className="space-y-1.5">
              <Label htmlFor="project-member-search">{t("projects.members.search")}</Label>
              <Input
                id="project-member-search"
                value={search}
                disabled={add.isPending}
                onChange={(event) => {
                  setSearch(event.target.value)
                  setSubjectId("")
                  add.reset()
                }}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="project-member-candidate">{t("projects.members.account")}</Label>
              <OptionMenu
                id="project-member-candidate"
                label={t("projects.members.account")}
                value={subjectId}
                options={matches.map((member) => ({
                  value: member.user_id,
                  label: member.username && member.email
                    ? `${member.username} (${member.email})`
                    : member.username || member.email || member.user_id,
                }))}
                placeholder={t(matches.length ? "projects.members.chooseMember" : "projects.members.noCandidates")}
                disabled={add.isPending || matches.length === 0}
                onChange={(value) => {
                  setSubjectId(value)
                  add.reset()
                }}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="new-project-member-role">{t("projects.members.role")}</Label>
              <OptionMenu<AssignableProjectRole>
                id="new-project-member-role"
                label={t("projects.members.role")}
                value={role}
                options={roles.map((value) => ({
                  value,
                  label: t(`projects.members.roles.${value}`),
                }))}
                placeholder={t("organizations.members.chooseRole")}
                disabled={add.isPending}
                onChange={setRole}
              />
            </div>
            {add.isError && (
              <p className="text-sm text-destructive" role="alert">
                {t(addProjectMemberErrorKey(add.error))}
              </p>
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={add.isPending} onClick={close}>
              {t("common.actions.cancel")}
            </Button>
            <Button type="submit" disabled={!canSubmit} aria-busy={add.isPending}>
              {t(add.isPending ? "common.saving" : "projects.members.add")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
