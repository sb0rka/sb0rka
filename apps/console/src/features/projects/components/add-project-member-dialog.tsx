import { useEffect, useId, useState, type FormEvent, type KeyboardEvent } from "react"
import { useTranslation } from "react-i18next"
import { Check, Search } from "lucide-react"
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

function memberLabel({ username, email, user_id }: OrganizationMember) {
  return username && email ? `${username} (${email})` : username || email || user_id
}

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
  const memberInputId = useId()
  const listboxId = `${memberInputId}-options`
  const [search, setSearch] = useState("")
  const [subjectId, setSubjectId] = useState("")
  const [memberListOpen, setMemberListOpen] = useState(false)
  const [activeMemberId, setActiveMemberId] = useState("")
  const [role, setRole] = useState<AssignableProjectRole>("viewer")
  const add = useAddProjectMember()
  const selectedMember = candidates.find((member) => member.user_id === subjectId)
  const term = search.trim().toLocaleLowerCase()
  const matches = candidates.filter(({ username, email }) =>
    !term || [username, email].some((value) => value?.toLocaleLowerCase().includes(term)),
  )
  const activeIndex = matches.findIndex((member) => member.user_id === activeMemberId)
  const activeOptionId = memberListOpen && activeIndex >= 0 ? `${listboxId}-${activeMemberId}` : undefined
  const canSubmit = Boolean(selectedMember) && roles.includes(role) && !add.isPending

  useEffect(() => {
    if (activeOptionId) document.getElementById(activeOptionId)?.scrollIntoView({ block: "nearest" })
  }, [activeOptionId])

  function closeMemberList() {
    setMemberListOpen(false)
    setActiveMemberId("")
  }

  function selectMember(member: OrganizationMember) {
    setSubjectId(member.user_id)
    setSearch("")
    closeMemberList()
    add.reset()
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
      <DialogContent onEscapeKeyDown={(event) => {
        if (memberListOpen) {
          event.preventDefault()
          if (!event.isComposing) closeMemberList()
        }
      }}>
        <DialogHeader>
          <DialogTitle>{t("projects.members.add")}</DialogTitle>
          <DialogDescription>{t("projects.members.addDescription")}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-4 px-6">
            <div className="space-y-1.5">
              <Label id={`${memberInputId}-label`} htmlFor={memberInputId}>{t("projects.members.account")}</Label>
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
                  value={selectedMember ? memberLabel(selectedMember) : search}
                  disabled={add.isPending}
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  onBlur={closeMemberList}
                  onClick={(event) => {
                    if (!memberListOpen && selectedMember) event.currentTarget.select()
                    setMemberListOpen(true)
                  }}
                  onChange={(event) => {
                    setSearch(event.target.value)
                    setSubjectId("")
                    setActiveMemberId("")
                    setMemberListOpen(true)
                    add.reset()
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
                          aria-selected={member.user_id === subjectId}
                          data-active={member.user_id === activeMemberId}
                          className="m-1 flex cursor-pointer items-center justify-between gap-2 rounded-sm px-2 py-1.5 text-sm hover:bg-accent hover:text-accent-foreground data-[active=true]:bg-accent data-[active=true]:text-accent-foreground"
                          onMouseDown={(event) => event.preventDefault()}
                          onClick={() => selectMember(member)}
                        >
                          <span className="[overflow-wrap:anywhere]">{memberLabel(member)}</span>
                          {member.user_id === subjectId && <Check className="size-4 shrink-0" aria-hidden />}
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
