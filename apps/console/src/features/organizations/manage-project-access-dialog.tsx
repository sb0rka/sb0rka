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
} from "@sb0rka/ui"
import { useConfirmDialog } from "@/components/confirm-dialog-provider"
import type { OrganizationMember } from "./api"
import type { useOrganizationMembers } from "./hooks"
import type { ProjectAccessRoster } from "./project-access-eligibility"
import { ProjectAccessManagerRow, type ProjectAccessEdit } from "./project-access-manager-row"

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
  const reduceMotion = useReducedMotion()
  const searchId = useId()
  const scroll = useRef<HTMLDivElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const searchInput = useRef<HTMLInputElement>(null)
  const memberScroll = useRef(0)
  const actionLock = useRef(false)
  const members = (organization.data?.members ?? []).filter(({ user_id }) => user_id !== actorId)
  const onlyMemberId = members.length === 1 ? members[0].user_id : undefined
  const [memberId, setMemberId] = useState(() => {
    if (memberLocked) return initialMemberId ?? ""
    return members.find(({ user_id }) => user_id === initialMemberId)?.user_id ?? onlyMemberId ?? ""
  })
  const [search, setSearch] = useState("")
  const [draft, setDraft] = useState<ProjectAccessEdit | null>(null)
  const [editFooter, setEditFooter] = useState<HTMLDivElement | null>(null)
  const [busy, setBusy] = useState(false)
  const member = members.find(({ user_id }) => user_id === memberId)
  const manageView = Boolean(member) || Boolean(memberLocked)
  const canGoBack = manageView && !memberLocked && members.length > 1
  const edit = member && draft?.memberId === member.user_id
    && rosters.some(({ project }) => project.public_id === draft.projectId) ? draft : null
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
  const memberListReady = !manageView && organization.isSuccess && members.length > 0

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

  function leaveView(next: () => void) {
    if (actionLock.current) return
    if (!edit) {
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
        setDraft(null)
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
        <DialogHeader className="flex-row items-center gap-2 pb-4 pr-12">
          {canGoBack && (
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="-ml-2 size-8 shrink-0"
              aria-label={t("organizations.projectAccess.backToMembers")}
              disabled={busy}
              onClick={() => leaveView(() => setMemberId(""))}
            >
              <ArrowLeft className="size-4" aria-hidden />
            </Button>
          )}
          <DialogTitle ref={heading} tabIndex={-1} className="text-xl">
            {t("organizations.projectAccess.manageTitle")}
          </DialogTitle>
        </DialogHeader>
        <div ref={scroll} className="min-h-0 overflow-y-auto overflow-x-hidden px-6 pb-4">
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
                <>
                  <div className="mb-5 text-sm [overflow-wrap:anywhere]">
                    <p className="font-semibold">{memberName(member)}</p>
                    {member.email && member.email !== memberName(member) && (
                      <p className="text-muted-foreground">{member.email}</p>
                    )}
                  </div>
                  {projects.length > 0 ? (
                    <>
                      <div
                        aria-hidden
                        className="hidden grid-cols-[minmax(0,1fr)_11.5rem] gap-4 pb-2 text-xs font-medium text-muted-foreground min-[440px]:grid"
                      >
                        <span>{t("organizations.projectAccess.project")}</span>
                        <span>{t("organizations.projectAccess.access")}</span>
                      </div>
                      <ul aria-label={t("organizations.projectAccess.projects")} className="divide-y divide-border border-t border-border">
                        {projects.map(({ project, roster }) => (
                          <ProjectAccessManagerRow
                            key={`${member.user_id}:${project.public_id}`}
                            project={project}
                            roster={roster}
                            actorId={actorId}
                            memberId={member.user_id}
                            memberName={memberName(member)}
                            edit={edit?.projectId === project.public_id ? edit : null}
                            editFooter={editFooter}
                            editingAnother={Boolean(edit && edit.projectId !== project.public_id)}
                            setEdit={setDraft}
                            dialogBusy={busy}
                            runAction={runAction}
                          />
                        ))}
                      </ul>
                    </>
                  ) : (
                    <p role="status" className="text-sm text-muted-foreground">{t("projects.noProjects")}</p>
                  )}
                </>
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
                            setDraft(null)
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
        <DialogFooter className="justify-end border-t border-border py-3">
          <div ref={setEditFooter} className="min-w-0 flex-1 empty:hidden" />
          {(!edit || !organization.isSuccess) && (
            <Button type="button" variant="outline" disabled={busy} onClick={() => leaveView(close)}>
              {t(manageView ? "common.a11y.close" : "common.actions.cancel")}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
