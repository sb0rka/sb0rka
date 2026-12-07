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
import type { OrganizationMember } from "./api"
import { OptionMenu } from "./components"
import type { GrantableProject } from "./project-access-eligibility"

export interface GrantRecipient {
  member: OrganizationMember
  projects: GrantableProject[]
}

type GrantProjectAccessDialogProps = {
  close: () => void
  initialProjectId?: string
  onCloseAutoFocus?: (event: Event) => void
} & (
  | { recipient: GrantRecipient; recipients?: never; initialMemberId?: never }
  | { recipient?: never; recipients: GrantRecipient[]; initialMemberId?: string }
)

export function GrantProjectAccessDialog({
  recipient,
  recipients,
  initialMemberId,
  initialProjectId,
  close,
  onCloseAutoFocus,
}: GrantProjectAccessDialogProps) {
  const { t } = useTranslation()
  const { showSuccess } = useToast()
  const [memberId, setMemberId] = useState(initialMemberId ?? "")
  const [projectId, setProjectId] = useState("")
  const [roleSelection, setRoleSelection] = useState<{ projectId: string; role: AssignableProjectRole }>()
  const add = useAddProjectMember()
  const selectedRecipient = recipient ?? recipients?.find(({ member }) => member.user_id === memberId)
  const member = selectedRecipient?.member
  const projects = selectedRecipient?.projects ?? []
  const project = projectId
    ? projects.find(({ id }) => id === projectId)
    : projects.find(({ id }) => id === initialProjectId) ?? (projects.length === 1 ? projects[0] : undefined)
  const roles = project?.roles ?? []
  const role = roleSelection && roleSelection.projectId === project?.id ? roleSelection.role : "viewer"
  const canSubmit = Boolean(member && project && roles.includes(role) && !add.isPending)

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!member || !project || !canSubmit) return
    const name = member.username || member.email || member.user_id
    add.mutate({ projectId: project.id, subjectId: member.user_id, role }, {
      onSuccess: () => {
        showSuccess(t("organizations.projectAccess.granted", { name, project: project.name }))
        close()
      },
    })
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !add.isPending) close() }}>
      <DialogContent onCloseAutoFocus={onCloseAutoFocus}>
        <DialogHeader>
          <DialogTitle>{t("organizations.projectAccess.grant")}</DialogTitle>
          <DialogDescription>
            {recipient
              ? t("organizations.projectAccess.description", {
                  name: recipient.member.username || recipient.member.email || recipient.member.user_id,
                })
              : t("organizations.projectAccess.selectDescription")}
          </DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={submit}>
          <div className="space-y-4 px-6">
            {recipients && (
              <div className="space-y-1.5">
                <Label htmlFor="grant-access-member">{t("projects.members.account")}</Label>
                <OptionMenu
                  id="grant-access-member"
                  label={t("projects.members.account")}
                  value={member?.user_id ?? ""}
                  options={recipients.map(({ member }) => ({
                    value: member.user_id,
                    label: member.username && member.email
                      ? `${member.username} (${member.email})`
                      : member.username || member.email || member.user_id,
                  })).sort((left, right) => left.label.localeCompare(right.label))}
                  placeholder={t(recipients.length > 0
                    ? "organizations.projectAccess.chooseMember"
                    : "organizations.projectAccess.noEligibleMembers")}
                  disabled={add.isPending || recipients.length === 0}
                  onChange={(value) => {
                    setMemberId(value)
                    setProjectId("")
                    setRoleSelection(undefined)
                    add.reset()
                  }}
                />
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="grant-access-project">{t("projects.fallbackProject")}</Label>
              <OptionMenu
                id="grant-access-project"
                label={t("projects.fallbackProject")}
                value={project?.id ?? ""}
                options={projects.map(({ id, name }) => ({ value: id, label: name }))}
                placeholder={t(!member || projects.length > 0
                  ? "organizations.projectAccess.chooseProject"
                  : "organizations.projectAccess.noProjects")}
                disabled={add.isPending || projects.length === 0}
                onChange={(value) => {
                  setProjectId(value)
                  setRoleSelection(undefined)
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
                onChange={(value) => {
                  if (project) {
                    setProjectId(project.id)
                    setRoleSelection({ projectId: project.id, role: value })
                  }
                  add.reset()
                }}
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
