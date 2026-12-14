import { useId, useLayoutEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { ArrowLeft, ChevronRight, Search } from "lucide-react"
import { motion, useReducedMotion } from "framer-motion"
import {
  Button,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  useToast,
} from "@sb0rka/ui"
import { useConfirmDialog } from "@/components/confirm-dialog-provider"
import type { OrganizationMember } from "./api"
import type { useOrganizationMembers } from "./hooks"
import type { ProjectAccessRoster } from "./project-access-eligibility"
import { ProjectAccessManagerRow } from "./project-access-manager-row"
import { useProjectAccessEdits } from "./use-project-access-edits"

interface ManageProjectAccessDialogProps {
  organization: ReturnType<typeof useOrganizationMembers>
  rosters: ProjectAccessRoster[]
  actorId?: string
  initialMemberId?: string
  memberLocked?: boolean
  preferredProjectId?: string
  close: () => void
  onCloseAutoFocus: (event: Event) => void
}

function memberName(member: OrganizationMember) {
  return member.username || member.email || member.user_id
}

export function ManageProjectAccessDialog({
  organization,
  rosters,
  actorId,
  initialMemberId,
  memberLocked,
  preferredProjectId,
  close,
  onCloseAutoFocus,
}: ManageProjectAccessDialogProps) {
  const { t, i18n } = useTranslation()
  const confirm = useConfirmDialog()
  const { showError } = useToast()
  const reduceMotion = useReducedMotion()
  const searchId = useId()
  const scroll = useRef<HTMLDivElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const searchInput = useRef<HTMLInputElement>(null)
  const saveButton = useRef<HTMLButtonElement>(null)
  const memberScroll = useRef(0)
  const actionLock = useRef(false)
  const members = (organization.data?.members ?? []).filter(({ user_id }) => user_id !== actorId)
  const onlyMemberId = members.length === 1 ? members[0].user_id : undefined
  const [memberId, setMemberId] = useState(() => {
    if (memberLocked) return initialMemberId ?? ""
    return members.find(({ user_id }) => user_id === initialMemberId)?.user_id ?? onlyMemberId ?? ""
  })
  const [search, setSearch] = useState("")
  const [busy, setBusy] = useState(false)
  const member = members.find(({ user_id }) => user_id === memberId)
  const manageView = Boolean(member) || Boolean(memberLocked)
  const canGoBack = manageView && !memberLocked && members.length > 1
  const { compare } = new Intl.Collator(i18n.resolvedLanguage, { numeric: true, sensitivity: "base" })
  const term = search.trim().toLocaleLowerCase(i18n.resolvedLanguage)
  const matches = members
    .filter((candidate) => !term || [memberName(candidate), candidate.email].some(
      (value) => value?.toLocaleLowerCase(i18n.resolvedLanguage).includes(term),
    ))
    .sort((left, right) => compare(memberName(left), memberName(right)) || compare(left.email ?? "", right.email ?? ""))
  const projects = [...rosters].sort((left, right) =>
    Number(right.project.public_id === preferredProjectId) - Number(left.project.public_id === preferredProjectId)
      || compare(left.project.name, right.project.name),
  )
  const { rows, edits, canSave, saving, save, clear } = useProjectAccessEdits(projects, memberId, actorId)
  const hasEdits = edits.length > 0
  const grantOnly = edits.length === 1 && edits[0].edit.originalRole === null
  const memberListReady = !manageView && organization.isSuccess && members.length > 0
  const readyToSave = useRef<typeof edits>([])

  // Rosters may refresh while the confirmation dialog is open.
  useLayoutEffect(() => {
    readyToSave.current = member && organization.isSuccess && canSave ? edits : []
    return () => { readyToSave.current = [] }
  }, [member, organization.isSuccess, canSave, edits])

  useLayoutEffect(() => {
    if (organization.isSuccess && onlyMemberId && !memberId && !memberLocked) setMemberId(onlyMemberId)
  }, [organization.isSuccess, onlyMemberId, memberId, memberLocked])

  useLayoutEffect(() => {
    if (scroll.current) scroll.current.scrollTop = manageView ? 0 : memberScroll.current
    const target = memberListReady ? searchInput.current : heading.current
    target?.focus({ preventScroll: true })
  }, [manageView, memberListReady])

  async function runAction(action: () => Promise<void>) {
    if (actionLock.current) return
    actionLock.current = true
    setBusy(true)
    try {
      await action()
    } finally {
      actionLock.current = false
      setBusy(false)
    }
  }

  function focusProject(projectId?: string) {
    const target = projectId && scroll.current?.querySelector<HTMLElement>(`[data-project-id="${CSS.escape(projectId)}"]`)
    if (target) target.focus()
    else heading.current?.focus()
  }

  async function saveChanges() {
    if (!member || !canSave) return
    const revocations = edits.filter(({ edit }) => edit.role === null)
    if (revocations.length) {
      const mixed = revocations.length !== edits.length
      const confirmed = await confirm({
        title: t("projects.members.revokeTitle", { name: memberName(member) }),
        description: t("organizations.projectAccess.revokeDescription", { count: revocations.length }),
        infoNode: (
          <div className="min-w-0 space-y-3 px-6 pb-6 text-sm">
            <ul tabIndex={0} className="max-h-[35dvh] space-y-1 overflow-y-auto [overflow-wrap:anywhere]">
              {revocations.map(({ project }) => (
                <li key={project.public_id} className="font-medium">{project.name}</li>
              ))}
            </ul>
            {mixed && <p className="text-muted-foreground">{t("organizations.projectAccess.saveOtherChanges")}</p>}
          </div>
        ),
        confirmText: mixed ? t("organizations.projectAccess.saveAll") : t("projects.members.revoke"),
        confirmVariant: "destructive",
        returnFocusTo: () => saveButton.current && !saveButton.current.disabled
          ? saveButton.current : heading.current ?? undefined,
      })
      if (!confirmed) return
      const latest = readyToSave.current
      if (latest.length !== edits.length || edits.some(({ project, edit }, index) =>
        latest[index].edit !== edit || latest[index].project.name !== project.name
      )) {
        showError(t("organizations.projectAccess.accessChanged"))
        return
      }
    }
    focusProject(await save())
  }

  function leaveView(next: () => void) {
    if (actionLock.current) return
    if (!hasEdits) {
      next()
      return
    }
    void runAction(async () => {
      const discard = await confirm({
        title: t("organizations.projectAccess.discardTitle"),
        description: t("organizations.projectAccess.discardDescription"),
        confirmText: t("organizations.projectAccess.discard"),
        returnFocusTo: () => searchInput.current ?? heading.current ?? undefined,
      })
      if (discard) {
        clear()
        next()
      }
    })
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open) leaveView(close) }}>
      <DialogContent
        className="max-h-[calc(100dvh-1rem)] w-[calc(100%_-_2rem)] max-w-[560px] grid-rows-[auto_minmax(0,1fr)_auto] gap-0 overflow-hidden motion-reduce:animate-none"
        aria-describedby={undefined}
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          const target = memberListReady ? searchInput.current : heading.current
          target?.focus()
        }}
        onCloseAutoFocus={onCloseAutoFocus}
      >
        <DialogHeader className="flex-row items-start gap-2 pb-5 pr-12">
          {canGoBack && (
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="-ml-2 -mt-0.5 size-8 shrink-0"
              aria-label={t("organizations.projectAccess.backToMembers")}
              disabled={busy}
              onClick={() => leaveView(() => setMemberId(""))}
            >
              <ArrowLeft className="size-4" aria-hidden />
            </Button>
          )}
          <div className="min-w-0">
            <DialogTitle ref={heading} tabIndex={-1} className="text-xl outline-none">
              {t("organizations.projectAccess.manageTitle")}
            </DialogTitle>
            {member && organization.isSuccess && (
              <div className="mt-1 flex flex-wrap items-baseline gap-x-2 text-sm [overflow-wrap:anywhere]">
                <span className="font-medium">{memberName(member)}</span>
                {member.email && member.email !== memberName(member) && (
                  <span className="text-muted-foreground">{member.email}</span>
                )}
              </div>
            )}
          </div>
        </DialogHeader>
        <div ref={scroll} className="min-h-0 overflow-y-auto overflow-x-hidden px-6 pb-2">
          <motion.div
            key={manageView ? "projects" : "members"}
            initial={reduceMotion ? false : { x: manageView ? 12 : -12 }}
            animate={{ x: 0 }}
            transition={{ duration: reduceMotion ? 0 : 0.16, ease: "easeOut" }}
          >
            {organization.isError ? (
              <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                <p role="status">{t("projects.members.organizationLoadError")}</p>
                <Button type="button" size="sm" variant="outline" disabled={busy || organization.isFetching}
                  onClick={() => void organization.refetch()}>
                  {t("organizations.retry")}
                </Button>
              </div>
            ) : organization.isPending ? (
              <p role="status" className="text-sm text-muted-foreground">{t("common.loading")}</p>
            ) : manageView ? (
              member ? (
                projects.length > 0 ? (
                  <div className="grid grid-cols-1 gap-x-4 min-[500px]:grid-cols-[minmax(0,1fr)_minmax(11.5rem,max-content)]">
                    <div
                      aria-hidden
                      className="col-span-full hidden grid-cols-subgrid pb-2 text-xs font-medium text-muted-foreground min-[500px]:grid"
                    >
                      <span>{t("organizations.projectAccess.project")}</span>
                      <span>{t("organizations.projectAccess.access")}</span>
                    </div>
                    <ul
                      aria-label={t("organizations.projectAccess.projects")}
                      className="col-span-full -mx-2 grid grid-cols-subgrid divide-y divide-muted border-t border-muted"
                    >
                      {rows.map((row) => (
                        <ProjectAccessManagerRow
                          key={`${member.user_id}:${row.project.public_id}`}
                          row={row}
                          memberName={memberName(member)}
                          saving={saving}
                          dialogBusy={busy}
                        />
                      ))}
                    </ul>
                  </div>
                ) : (
                  <p role="status" className="text-sm text-muted-foreground">{t("projects.noProjects")}</p>
                )
              ) : (
                <p role="status" className="text-sm text-muted-foreground">{t("projects.members.unavailable")}</p>
              )
            ) : members.length === 0 ? (
              <p role="status" className="text-sm text-muted-foreground">{t("organizations.projectAccess.noMembers")}</p>
            ) : (
              <>
                <label htmlFor={searchId} className="sr-only">{t("organizations.projectAccess.searchMembers")}</label>
                <div className="sticky top-0 z-10 bg-card pb-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                  <Input
                    id={searchId}
                    ref={searchInput}
                    type="search"
                    placeholder={t("organizations.projectAccess.searchMembers")}
                    className="pl-9"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                  />
                </div>
                {matches.length ? (
                  <ul aria-label={t("tabs.members")} className="mt-3 divide-y divide-border">
                    {matches.map((candidate) => (
                      <li key={candidate.user_id}>
                        <button
                          type="button"
                          className="flex w-full items-center justify-between gap-3 rounded-sm px-2 py-2.5 text-left text-sm hover:bg-muted focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
                          onClick={() => {
                            memberScroll.current = scroll.current?.scrollTop ?? 0
                            clear()
                            setMemberId(candidate.user_id)
                          }}
                        >
                          <span className="min-w-0 [overflow-wrap:anywhere]">
                            <span className="block font-medium">{memberName(candidate)}</span>
                            {candidate.email && candidate.email !== memberName(candidate) && (
                              <span className="block text-xs text-muted-foreground">{candidate.email}</span>
                            )}
                          </span>
                          <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p role="status" className="mt-3 text-sm text-muted-foreground">{t("projects.members.noCandidates")}</p>
                )}
              </>
            )}
          </motion.div>
        </div>
        <DialogFooter className="justify-end border-t border-border py-3 max-[374px]:px-4">
          {hasEdits && member && organization.isSuccess ? (
            <form
              className="flex w-full min-w-0 flex-wrap items-center justify-end gap-2"
              onSubmit={(event) => {
                event.preventDefault()
                void runAction(saveChanges)
              }}
            >
              <span role="status" className="flex-auto text-sm text-muted-foreground max-[440px]:text-xs">
                {t("organizations.projectAccess.changes", { count: edits.length })}
              </span>
              <div className="flex flex-wrap justify-end gap-2 [&>button]:px-3 max-[440px]:[&>button]:px-2 max-[440px]:[&>button]:text-xs">
                <Button type="button" variant="outline" disabled={busy} onClick={() => {
                  clear()
                  focusProject(edits[0].project.public_id)
                }}>
                  {t("organizations.projectAccess.discard")}
                </Button>
                <Button ref={saveButton} type="submit" disabled={busy || !canSave} aria-busy={saving}>
                  {saving ? t("common.saving") : grantOnly ? t("organizations.projectAccess.grantShort") : (
                    <>
                      <span className="hidden min-[580px]:inline">{t("common.actions.saveChanges")}</span>
                      <span className="min-[580px]:hidden">{t("organizations.projectAccess.saveShort")}</span>
                    </>
                  )}
                </Button>
              </div>
            </form>
          ) : (
            <Button type="button" variant="outline" disabled={busy} onClick={() => leaveView(close)}>
              {t(manageView ? "common.a11y.close" : "common.actions.cancel")}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
