import { useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { Button, TabsContent } from "@sb0rka/ui"
import { SlideIn } from "@/components/motion/page-entrance"
import { useAuth } from "@/features/auth/auth-provider"
import { OrganizationStatus } from "@/features/organizations/components"
import { useOrganizationMembers } from "@/features/organizations/hooks"
import { ManageProjectAccessDialog } from "@/features/organizations/manage-project-access-dialog"
import { canManageProjectAccess } from "@/features/organizations/project-access-eligibility"
import type { ProjectResponse } from "../api"
import { useProjectMembers } from "../hooks"
import { isOrganizationProject } from "../project-ownership"
import { ProjectAccessTable } from "./project-access-table"

export function MembersTab({ project }: { project: ProjectResponse }) {
  return (
    <TabsContent value="members" className="mx-auto w-full min-w-0 max-w-[1280px] data-[state=inactive]:hidden">
      <ProjectMembers project={project} />
    </TabsContent>
  )
}

function ProjectMembers({ project }: { project: ProjectResponse }) {
  const { t } = useTranslation()
  const { user } = useAuth()
  const [manageOpen, setManageOpen] = useState(false)
  const [memberFilter, setMemberFilter] = useState("")
  const heading = useRef<HTMLHeadingElement>(null)
  const manageButton = useRef<HTMLButtonElement>(null)
  const projectId = project.public_id
  const organizationId = isOrganizationProject(project) ? project.owner_subject_id : ""
  const roster = useProjectMembers(projectId)
  const organization = useOrganizationMembers(organizationId)
  const canManage = Boolean(organizationId) && canManageProjectAccess(roster, user?.id)
  const rosters = [{ project, roster }]
  const organizationMembers = organization.isSuccess ? organization.data.members : []
  const identities = new Map<string, { username?: string; email?: string }>(
    organizationMembers.map((member) => [member.user_id, member]),
  )
  if (user) identities.set(user.id, user)

  return (
    <>
      <SlideIn className="mb-6 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5">
        <h2 ref={heading} tabIndex={-1} className="min-w-0 flex-1 text-2xl font-semibold tracking-tight lg:flex-auto">
          {t("tabs.members")}
        </h2>
        {canManage && (
          <Button
            ref={manageButton}
            type="button"
            className="shrink-0"
            disabled={organization.isPending}
            onClick={() => setManageOpen(true)}
          >
            {t("organizations.projectAccess.manage")}
          </Button>
        )}
      </SlideIn>
      {roster.isPending ? (
        <OrganizationStatus loading />
      ) : roster.isError && !canManage ? (
        <OrganizationStatus error action={
          <Button variant="outline" disabled={roster.isFetching} onClick={() => void roster.refetch()}>
            {t("organizations.retry")}
          </Button>
        }>
          {t("projects.members.loadError")}
        </OrganizationStatus>
      ) : (
        <ProjectAccessTable
          label={t("tabs.members")}
          rosters={rosters}
          identities={identities}
          userId={user?.id}
          memberFilter={memberFilter}
          onMemberFilterChange={setMemberFilter}
          toolbarStatus={organization.isError && (
            <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground" role="status">
              {t("projects.members.organizationLoadError")}
              <Button size="sm" variant="outline" disabled={organization.isFetching} onClick={() => void organization.refetch()}>
                {t("organizations.retry")}
              </Button>
            </div>
          )}
        />
      )}
      {manageOpen && (
        <ManageProjectAccessDialog
          organization={organization}
          rosters={rosters}
          actorId={user?.id}
          close={() => setManageOpen(false)}
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            const button = manageButton.current
            const focusTarget = button && !button.disabled ? button : heading.current
            focusTarget?.focus()
          }}
        />
      )}
    </>
  )
}
