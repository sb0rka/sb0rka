import { useId, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { Button, TabsContent } from "@sb0rka/ui"
import { SlideIn } from "@/components/motion/page-entrance"
import { useAuth } from "@/features/auth/auth-provider"
import { OrganizationStatus } from "@/features/organizations/components"
import { GrantProjectAccessDialog } from "@/features/organizations/grant-project-access-dialog"
import { useOrganizationMembers } from "@/features/organizations/hooks"
import type { ProjectResponse } from "../api"
import { useProjectMemberActionsPending, useProjectMembers } from "../hooks"
import { projectRolesActorCanAssign } from "../project-member-roles"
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
  const [grantOpen, setGrantOpen] = useState(false)
  const [memberFilter, setMemberFilter] = useState("")
  const grantDescriptionId = useId()
  const heading = useRef<HTMLHeadingElement>(null)
  const grantButton = useRef<HTMLButtonElement>(null)
  const projectId = project.public_id
  const organizationId = isOrganizationProject(project) ? project.owner_subject_id : ""
  const roster = useProjectMembers(projectId)
  const organization = useOrganizationMembers(organizationId)
  const busy = useProjectMemberActionsPending(projectId)
  const memberships = roster.data?.members ?? []
  const actorRole = memberships.find((member) => member.subject_id === user?.id)?.role
  const roles = projectRolesActorCanAssign(actorRole)
  const canGrantAccess = Boolean(organizationId) && roles.length > 0

  const memberIds = new Set(memberships.map((member) => member.subject_id))
  const organizationMembers = organization.isSuccess ? organization.data.members : []
  const identities = new Map<string, { username?: string; email?: string }>(
    organizationMembers.map((member) => [member.user_id, member]),
  )
  if (user) identities.set(user.id, user)
  const candidates = organizationMembers.filter((member) => !memberIds.has(member.user_id))
  const eligibilityChecked = roster.isSuccess && organization.isSuccess
  const showGrantDescription = eligibilityChecked && candidates.length === 0
  const grantDisabled = !eligibilityChecked || busy || showGrantDescription
  const grantProject = { id: projectId, name: project.name, roles }

  return (
    <>
      <SlideIn className="mb-6 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5">
        <h2 ref={heading} tabIndex={-1} className="min-w-0 flex-1 text-2xl font-semibold tracking-tight lg:flex-auto">
          {t("tabs.members")}
        </h2>
        {canGrantAccess && (
          <div className="contents lg:ml-auto lg:flex lg:max-w-full lg:items-center lg:gap-3">
            <Button
              ref={grantButton}
              type="button"
              className="shrink-0 lg:order-last"
              variant={grantDisabled ? "outline" : "default"}
              disabled={grantDisabled}
              aria-describedby={showGrantDescription ? grantDescriptionId : undefined}
              onClick={() => setGrantOpen(true)}
            >
              {t("organizations.projectAccess.grantShort")}
            </Button>
            {showGrantDescription && (
              <p id={grantDescriptionId} className="w-full text-balance text-right text-sm text-muted-foreground lg:w-auto">
                {t("organizations.projectAccess.allMembersHaveAccessToProject")}
              </p>
            )}
          </div>
        )}
      </SlideIn>
      {roster.isPending ? (
        <OrganizationStatus loading />
      ) : roster.isError && !canGrantAccess ? (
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
          rosters={[{ project, roster }]}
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
      {grantOpen && (
        <GrantProjectAccessDialog
          fixedProject={grantProject}
          recipients={eligibilityChecked && canGrantAccess
            ? candidates.map((member) => ({ member, projects: [grantProject] }))
            : []}
          close={() => setGrantOpen(false)}
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            const button = grantButton.current
            const focusTarget = button && !button.disabled ? button : heading.current
            focusTarget?.focus()
          }}
        />
      )}
    </>
  )
}
