import { useEffect, useId, useState, type FormEvent, type KeyboardEvent } from "react"
import { useTranslation } from "react-i18next"
import { Check, Search } from "lucide-react"
import {
  Button,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  useToast,
} from "@sb0rka/ui"
import type { AssignableProjectRole } from "@/features/projects/api"
import { useAddProjectMember } from "@/features/projects/hooks"
import { addProjectMemberErrorKey } from "@/features/projects/project-member-error"
import type { OrganizationMember } from "./api"
import { OptionMenu } from "./components"
import type { GrantableProject } from "./project-access-eligibility"

type GrantProject = Pick<GrantableProject, "id" | "name" | "roles">

interface GrantRecipient {
  member: OrganizationMember
  projects: GrantProject[]
}

type GrantProjectAccessDialogProps = {
  close: () => void
  initialProjectId?: string
  onCloseAutoFocus?: (event: Event) => void
} & (
  | { recipient: GrantRecipient; recipients?: never; initialMemberId?: never; fixedProject?: never }
  | { recipient?: never; recipients: GrantRecipient[]; initialMemberId?: string; fixedProject?: Pick<GrantProject, "id" | "name"> }
)

function memberLabel({ username, email, user_id }: OrganizationMember) {
  return username && email ? `${username} (${email})` : username || email || user_id
}

function ReadOnlyGrantField({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <dl className="space-y-1.5 text-sm">
      <dt className="font-medium">{label}</dt>
      <dd className="min-h-9 rounded-md bg-muted px-4 py-2 text-foreground [overflow-wrap:anywhere]">{value}</dd>
      {hint && <dd className="text-xs text-muted-foreground">{hint}</dd>}
    </dl>
  )
}

export function GrantProjectAccessDialog({
  recipient,
  recipients,
  initialMemberId,
  initialProjectId,
  fixedProject,
  close,
  onCloseAutoFocus,
}: GrantProjectAccessDialogProps) {
  const { t } = useTranslation()
  const { showSuccess } = useToast()
  const memberInputId = useId()
  const listboxId = `${memberInputId}-options`
  const [search, setSearch] = useState("")
  const [memberListOpen, setMemberListOpen] = useState(false)
  const [activeMemberId, setActiveMemberId] = useState("")
  const [memberId, setMemberId] = useState(() =>
    recipients?.length === 1 ? recipients[0].member.user_id : initialMemberId ?? "",
  )
  const [projectId, setProjectId] = useState("")
  const [roleSelection, setRoleSelection] = useState<{ projectId: string; role: AssignableProjectRole }>()
  const add = useAddProjectMember()
  const selectedRecipient = recipient ?? recipients?.find(({ member }) => member.user_id === memberId)
  const member = selectedRecipient?.member
  const readOnlyMember = recipient?.member ?? (recipients?.length === 1 ? member : undefined)
  const memberLabelText = t("projects.members.account")
  const projects = selectedRecipient?.projects ?? []
  const chosenProjectId = fixedProject?.id ?? (projectId || initialProjectId)
  const project = projects.find(({ id }) => id === chosenProjectId)
    ?? (!fixedProject && !projectId && projects.length === 1 ? projects[0] : undefined)
  const roles = project?.roles ?? []
  const role = roleSelection && roleSelection.projectId === project?.id ? roleSelection.role : "viewer"
  const selectedRole = roles.includes(role) ? role : ""
  const readOnlyProject = fixedProject ?? (projects.length === 1 ? project : undefined)
  const projectLabel = t("projects.fallbackProject")
  const roleLabel = t("organizations.projectAccess.role")
  const members = recipients?.map(({ member }) => member) ?? []
  const term = search.trim().toLocaleLowerCase()
  const matches = members.filter(({ username, email }) =>
    !term || [username, email].some((value) => value?.toLocaleLowerCase().includes(term)),
  ).sort((left, right) => memberLabel(left).localeCompare(memberLabel(right)))
  const activeIndex = matches.findIndex((member) => member.user_id === activeMemberId)
  const activeOptionId = memberListOpen && activeIndex >= 0 ? `${listboxId}-${activeMemberId}` : undefined
  const canSubmit = Boolean(member && project && selectedRole && !add.isPending)

  useEffect(() => {
    if (readOnlyMember) {
      setMemberListOpen(false)
      setActiveMemberId("")
    }
  }, [readOnlyMember])

  useEffect(() => {
    if (activeOptionId) document.getElementById(activeOptionId)?.scrollIntoView({ block: "nearest" })
  }, [activeOptionId])

  function closeMemberList() {
    setMemberListOpen(false)
    setActiveMemberId("")
  }

  function changeMember(id: string) {
    if (id !== memberId) {
      setMemberId(id)
      setProjectId("")
      setRoleSelection(undefined)
    }
    add.reset()
  }

  function selectMember(member: OrganizationMember) {
    changeMember(member.user_id)
    setSearch("")
    closeMemberList()
  }

  function handleMemberKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return

    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault()
      setMemberListOpen(true)
      if (!matches.length) return

      const lastIndex = matches.length - 1
      const nextIndex = event.key === "ArrowDown"
        ? Math.min(activeIndex + 1, lastIndex)
        : activeIndex < 0 ? lastIndex : Math.max(activeIndex - 1, 0)
      setActiveMemberId(matches[nextIndex].user_id)
    } else if (event.key === "Enter" && memberListOpen) {
      event.preventDefault()
      const match = matches[activeIndex] ?? (matches.length === 1 ? matches[0] : undefined)
      if (match) selectMember(match)
    }
  }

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
      <DialogContent
        aria-describedby={undefined}
        onCloseAutoFocus={onCloseAutoFocus}
        onEscapeKeyDown={(event) => {
          if (memberListOpen) {
            event.preventDefault()
            if (!event.isComposing) closeMemberList()
          }
        }}
      >
        <DialogHeader>
          <DialogTitle>{t("organizations.projectAccess.grant")}</DialogTitle>
        </DialogHeader>
        <form className="space-y-4" onSubmit={submit}>
          <div className="space-y-4 px-6">
            {readOnlyMember ? (
              <ReadOnlyGrantField
                label={memberLabelText}
                value={memberLabel(readOnlyMember)}
                hint={recipient ? undefined : t("organizations.projectAccess.onlyMemberAvailable")}
              />
            ) : recipients && (
              <div className="space-y-1.5">
                <Label id={`${memberInputId}-label`} htmlFor={memberInputId} className="block leading-5">
                  {memberLabelText}
                </Label>
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                  <Input
                    id={memberInputId}
                    className="pl-9"
                    role="combobox"
                    aria-autocomplete="list"
                    aria-expanded={memberListOpen}
                    aria-controls={memberListOpen ? listboxId : undefined}
                    aria-activedescendant={activeOptionId}
                    placeholder={t("projects.members.search")}
                    value={member ? memberLabel(member) : search}
                    disabled={add.isPending || members.length === 0}
                    autoComplete="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    onBlur={closeMemberList}
                    onClick={(event) => {
                      if (!memberListOpen && member) event.currentTarget.select()
                      setMemberListOpen(true)
                    }}
                    onChange={(event) => {
                      setSearch(event.target.value)
                      changeMember("")
                      setActiveMemberId("")
                      setMemberListOpen(true)
                    }}
                    onKeyDown={handleMemberKeyDown}
                  />
                  {memberListOpen && (
                    <div className="absolute inset-x-0 top-full z-10 mt-1 rounded-md border border-border bg-popover text-popover-foreground shadow-md">
                      <ul
                        id={listboxId}
                        role="listbox"
                        aria-labelledby={`${memberInputId}-label`}
                        className="max-h-44 overflow-y-auto overscroll-contain"
                      >
                        {matches.map((member) => (
                          <li
                            key={member.user_id}
                            id={`${listboxId}-${member.user_id}`}
                            role="option"
                            aria-selected={member.user_id === memberId}
                            data-active={member.user_id === activeMemberId}
                            className="m-1 flex cursor-pointer items-center justify-between gap-2 rounded-sm px-2 py-1.5 text-sm hover:bg-accent hover:text-accent-foreground data-[active=true]:bg-accent data-[active=true]:text-accent-foreground"
                            onMouseDown={(event) => event.preventDefault()}
                            onClick={() => selectMember(member)}
                          >
                            <span className="[overflow-wrap:anywhere]">{memberLabel(member)}</span>
                            {member.user_id === memberId && <Check className="size-4 shrink-0" aria-hidden />}
                          </li>
                        ))}
                      </ul>
                      {matches.length === 0 && (
                        <p className="px-3 py-2 text-sm text-muted-foreground" role="status">
                          {t("projects.members.noCandidates")}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}
            {readOnlyProject ? (
              <ReadOnlyGrantField
                label={projectLabel}
                value={readOnlyProject.name}
                hint={t("organizations.projectAccess.onlyProjectAvailable")}
              />
            ) : (
              <div className="space-y-1.5">
                <Label htmlFor="grant-access-project" className="block leading-5">{projectLabel}</Label>
                <OptionMenu
                  id="grant-access-project"
                  label={projectLabel}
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
            )}
            {roles.length === 1 && selectedRole ? (
              <ReadOnlyGrantField
                label={roleLabel}
                value={t(`projects.members.roles.${selectedRole}`)}
              />
            ) : (
              <div className="space-y-1.5">
                <Label htmlFor="grant-access-role" className="block leading-5">{roleLabel}</Label>
                <OptionMenu<AssignableProjectRole>
                  id="grant-access-role"
                  label={roleLabel}
                  value={selectedRole}
                  options={roles.map((value) => ({ value, label: t(`projects.members.roles.${value}`) }))}
                  placeholder={t("organizations.members.chooseRole")}
                  disabled={add.isPending || roles.length === 0}
                  onChange={(value) => {
                    if (project) {
                      setProjectId(project.id)
                      setRoleSelection({ projectId: project.id, role: value })
                    }
                    add.reset()
                  }}
                />
              </div>
            )}
            {add.isError && (
              <p className="text-sm text-destructive" role="alert">{t(addProjectMemberErrorKey(add.error))}</p>
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={add.isPending} onClick={close}>
              {t("common.actions.cancel")}
            </Button>
            <Button type="submit" disabled={!canSubmit} aria-busy={add.isPending}>
              {t(add.isPending ? "common.saving" : "organizations.projectAccess.grantShort")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
