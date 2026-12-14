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
import { getGrantableProjects, type ProjectAccessRoster } from "./project-access-eligibility"
import { ProjectAccessGrantRow } from "./project-access-grant-row"
import { useProjectAccessGrants } from "./use-project-access-grants"

interface GrantProjectAccessDialogProps {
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

export function GrantProjectAccessDialog({
  organization,
  rosters,
  actorId,
  initialMemberId,
  memberLocked,
  preferredProjectId,
  close,
  onCloseAutoFocus,
}: GrantProjectAccessDialogProps) {
  const { t, i18n } = useTranslation()
  const confirm = useConfirmDialog()
  const { showSuccess } = useToast()
  const reduceMotion = useReducedMotion()
  const searchId = useId()
  const scroll = useRef<HTMLDivElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const searchInput = useRef<HTMLInputElement>(null)
  const failureMessage = useRef<HTMLParagraphElement>(null)
  const memberScroll = useRef(0)
  const actionLock = useRef(false)
  const [action, setAction] = useState<"grant" | "discard" | null>(null)
  const [chosenMemberId, setChosenMemberId] = useState<string>()
  const [search, setSearch] = useState("")
  const busy = action !== null
  const { compare } = new Intl.Collator(i18n.resolvedLanguage, { numeric: true, sensitivity: "base" })
  const projects = getGrantableProjects(rosters, actorId).sort((left, right) =>
    Number(right.project.public_id === preferredProjectId) - Number(left.project.public_id === preferredProjectId)
      || compare(left.project.name, right.project.name),
  )
  const members = (organization.isSuccess ? organization.data.members : []).filter(({ user_id }) => user_id !== actorId)
  const candidates = members.filter(({ user_id }) => projects.some(({ memberIds }) => !memberIds.has(user_id)))
  const initialCandidate = candidates.find(({ user_id }) => user_id === initialMemberId)
    ?? (candidates.length === 1 ? candidates[0] : undefined)
  const memberId = (memberLocked ? initialMemberId : chosenMemberId ?? initialCandidate?.user_id) ?? ""
  const member = members.find(({ user_id }) => user_id === memberId)
  const projectView = Boolean(memberId) || Boolean(memberLocked)
  const canGoBack = projectView && !memberLocked && candidates.some(({ user_id }) => user_id !== memberId)
  const memberListReady = !projectView && candidates.length > 0
  const term = search.trim().toLocaleLowerCase(i18n.resolvedLanguage)
  const matches = candidates
    .filter((candidate) => !term || [memberName(candidate), candidate.email].some(
      (value) => value?.toLocaleLowerCase(i18n.resolvedLanguage).includes(term),
    ))
    .sort((left, right) => compare(memberName(left), memberName(right)) || compare(left.email ?? "", right.email ?? ""))
  const failedRosters = rosters.filter(({ roster }) => roster.isError)
  const loadingRosters = rosters.some(({ roster }) => roster.isPending)
  const { rows, selectedCount, unavailable, canGrant, grant, failure, clearUnavailable, clear } =
    useProjectAccessGrants(projects, memberId)

  useLayoutEffect(() => {
    // Keep the selected member in view when a roster refresh changes their eligibility.
    if (!memberLocked && chosenMemberId === undefined && memberId) setChosenMemberId(memberId)
  }, [memberLocked, chosenMemberId, memberId])

  useLayoutEffect(() => {
    if (scroll.current) scroll.current.scrollTop = projectView ? 0 : memberScroll.current
    const target = memberListReady ? searchInput.current : heading.current
    target?.focus({ preventScroll: true })
  }, [projectView, memberListReady])

  useLayoutEffect(() => {
    if (failure) failureMessage.current?.focus()
  }, [failure])

  async function runAction(kind: "grant" | "discard", run: () => Promise<void>) {
    if (actionLock.current) return
    actionLock.current = true
    setAction(kind)
    try {
      await run()
    } finally {
      actionLock.current = false
      setAction(null)
    }
  }

  function submitGrants() {
    if (!member || !canGrant) return
    void runAction("grant", async () => {
      if (await grant()) {
        showSuccess(t("organizations.projectAccess.granted"))
        close()
      }
    })
  }

  function leaveView(next: () => void) {
    if (actionLock.current) return
    if (!selectedCount) {
      next()
      return
    }
    const previousFocus = document.activeElement
    void runAction("discard", async () => {
      const discard = await confirm({
        title: t("organizations.projectAccess.discardTitle"),
        description: t("organizations.projectAccess.discardDescription"),
        confirmText: t("organizations.projectAccess.discard"),
        returnFocusTo: () => previousFocus instanceof HTMLElement && previousFocus.isConnected && !previousFocus.matches(":disabled")
          ? previousFocus : heading.current ?? undefined,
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
              onClick={() => leaveView(() => {
                clear()
                setChosenMemberId("")
              })}
            >
              <ArrowLeft className="size-4" aria-hidden />
            </Button>
          )}
          <div className="min-w-0">
            <DialogTitle ref={heading} tabIndex={-1} className="text-xl leading-snug outline-none">
              {t("organizations.projectAccess.grantTitle")}
            </DialogTitle>
            {member && (
              <div className="mt-1 flex flex-wrap items-baseline gap-x-2 text-sm [overflow-wrap:anywhere]">
                <span className="font-medium">{memberName(member)}</span>
                {member.email && member.email !== memberName(member) && (
                  <span className="text-muted-foreground">{member.email}</span>
                )}
              </div>
            )}
          </div>
        </DialogHeader>
        <div ref={scroll} className="min-h-0 overflow-y-auto overflow-x-hidden px-6 pb-3">
          <motion.div
            key={projectView ? "projects" : "members"}
            initial={reduceMotion ? false : { x: projectView ? 12 : -12 }}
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
            ) : (
              <div className="space-y-3">
                {failure && (
                  <p ref={failureMessage} tabIndex={-1} className="text-sm text-destructive">
                    {t(failure.total === 1 ? "organizations.projectAccess.grantFailed"
                      : "organizations.projectAccess.batchFailed", failure)}
                  </p>
                )}
                {projectView ? (
                  !member ? (
                    <p role="status" className="text-sm text-muted-foreground">{t("projects.members.unavailable")}</p>
                  ) : rows.length > 0 ? (
                    <div className="grid grid-cols-1 gap-x-4 min-[500px]:grid-cols-[minmax(0,1fr)_minmax(10rem,40%)]">
                      <div
                        aria-hidden
                        className="col-span-full hidden grid-cols-subgrid pb-2 text-xs font-medium text-muted-foreground min-[500px]:grid"
                      >
                        <span>{t("organizations.projectAccess.project")}</span>
                        <span>{t("projects.members.role")}</span>
                      </div>
                      <ul
                        aria-label={t("organizations.projectAccess.projects")}
                        className="col-span-full grid grid-cols-subgrid divide-y divide-border border-t border-border"
                      >
                        {rows.map((row) => <ProjectAccessGrantRow key={row.project.public_id} row={row} busy={busy} />)}
                      </ul>
                    </div>
                  ) : !loadingRosters && !failedRosters.length && (
                    <p role="status" className="text-sm text-muted-foreground">{t("organizations.projectAccess.noProjects")}</p>
                  )
                ) : candidates.length > 0 ? (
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
                      <ul aria-label={t("tabs.members")} className="divide-y divide-border">
                        {matches.map((candidate) => (
                          <li key={candidate.user_id}>
                            <button
                              type="button"
                              className="flex w-full items-center justify-between gap-3 rounded-sm px-2 py-2.5 text-left text-sm hover:bg-muted focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
                              onClick={() => {
                                memberScroll.current = scroll.current?.scrollTop ?? 0
                                setChosenMemberId(candidate.user_id)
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
                      <p role="status" className="text-sm text-muted-foreground">{t("projects.members.noCandidates")}</p>
                    )}
                  </>
                ) : !loadingRosters && !failedRosters.length && (
                  <p role="status" className="text-sm text-muted-foreground">{t("organizations.projectAccess.noMembers")}</p>
                )}
                {loadingRosters && <p role="status" className="text-sm text-muted-foreground">{t("common.loading")}</p>}
                {failedRosters.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                    <p role="status">{t("organizations.projectAccess.loadError")}</p>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={busy || failedRosters.some(({ roster }) => roster.isFetching)}
                      onClick={() => { for (const { roster } of failedRosters) void roster.refetch() }}
                    >
                      {t("organizations.retry")}
                    </Button>
                  </div>
                )}
                {unavailable.length > 0 && (
                  <div className="space-y-2 border-t border-border pt-3">
                    <ul aria-label={t("organizations.projectAccess.unavailableSelections")} className="space-y-2 text-sm">
                      {unavailable.map(([projectId, selection]) => (
                        <li key={projectId} className="[overflow-wrap:anywhere]">
                          <p className="font-medium">{selection.projectName}</p>
                          <p className="text-destructive">
                            {t(selection.errorKey ?? "organizations.projectAccess.grantUnavailable")}
                          </p>
                        </li>
                      ))}
                    </ul>
                    <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => {
                      clearUnavailable()
                      heading.current?.focus()
                    }}>
                      {t("organizations.projectAccess.clearUnavailable")}
                    </Button>
                  </div>
                )}
              </div>
            )}
          </motion.div>
        </div>
        <DialogFooter className="justify-end border-t border-border py-3 max-[374px]:px-4">
          <form
            className="flex w-full min-w-0 flex-wrap items-center justify-end gap-2"
            onSubmit={(event) => {
              event.preventDefault()
              submitGrants()
            }}
          >
            <span role="status" className="flex-auto text-sm text-muted-foreground">
              {selectedCount > 0 && t("organizations.projectAccess.selectedProjects", { count: selectedCount })}
            </span>
            <Button type="button" variant="outline" disabled={busy} onClick={() => leaveView(close)}>
              {t("common.actions.cancel")}
            </Button>
            {member && (
              <Button type="submit" disabled={busy || !canGrant} aria-busy={action === "grant"}>
                {t("organizations.projectAccess.grant")}
              </Button>
            )}
          </form>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
