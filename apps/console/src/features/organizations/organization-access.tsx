import { useId, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { Button } from "@sb0rka/ui"
import { SlideIn } from "@/components/motion/page-entrance"
import { ProjectAccessTable } from "@/features/projects/components/project-access-table"
import { useProjectRosters, useProjects } from "@/features/projects/hooks"
import { projectRolesActorCanAssign } from "@/features/projects/project-member-roles"
import { OptionMenu, OrganizationLoadError, OrganizationStatus } from "./components"
import { GrantProjectAccessDialog } from "./grant-project-access-dialog"
import { useOrganizationMembers } from "./hooks"
import { projectsAvailableToGrant, projectsWithAssignableRoles } from "./project-access-eligibility"

const projectFilterId = "organization-access-project"

export function OrganizationAccess({ id, userId }: { id: string; userId: string }) {
  const { t } = useTranslation()
  const [projectFilter, setProjectFilter] = useState("")
  const [memberFilter, setMemberFilter] = useState("")
  const [grantOpen, setGrantOpen] = useState(false)
  const grantDescriptionId = useId()
  const heading = useRef<HTMLHeadingElement>(null)
  const grantButton = useRef<HTMLButtonElement>(null)
  const projectList = useProjects()
  const projects = projectList.data?.projects.filter((project) => project.owner_subject_id === id) ?? []
  const organization = useOrganizationMembers(projects.length > 0 ? id : "")
  const rosters = useProjectRosters(projects.map((project) => project.public_id))

  const manageableProjects = projectsWithAssignableRoles(projects, rosters, userId)
  // Keep the action visible if a roster refresh fails after confirming permission.
  const canGrantAccess = rosters.some(({ data }) => {
    const actorRole = data?.members.find((member) => member.subject_id === userId)?.role
    return projectRolesActorCanAssign(actorRole).length > 0
  })
  const recipients = projectList.isSuccess && organization.isSuccess
    ? organization.data.members.flatMap((member) => {
        const available = projectsAvailableToGrant(manageableProjects, member.user_id, userId)
        return available.length > 0 ? [{ member, projects: available }] : []
      })
    : []
  const grantDisabled = recipients.length === 0
  const showGrantDescription = grantDisabled
    && projectList.isSuccess
    && organization.isSuccess
    && rosters.every((roster) => roster.isSuccess)

  const identities = new Map(
    organization.data?.members.map((member) => [member.user_id, member]),
  )
  const selectedProject = projects.find((project) => project.public_id === projectFilter)
  const table = (
    <ProjectAccessTable
      label={t("organizations.access.heading")}
      rosters={projects.map((project, index) => ({ project, roster: rosters[index] }))}
      identities={identities}
      userId={userId}
      memberFilter={memberFilter}
      onMemberFilterChange={setMemberFilter}
      showProjects
      selectedProjectId={selectedProject?.public_id}
      projectFilterId={projectFilterId}
      projectFilter={
        <OptionMenu
          id={projectFilterId}
          label={t("organizations.access.filterByProject")}
          value={selectedProject?.public_id ?? ""}
          options={[
            { value: "", label: t("projects.allProjects") },
            ...projects.map((project) => ({ value: project.public_id, label: project.name })),
          ]}
          onChange={setProjectFilter}
        />
      }
      toolbarStatus={organization.isError && (
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground" role="status">
          {t("projects.members.organizationLoadError")}
          <Button size="sm" variant="outline" disabled={organization.isFetching} onClick={() => void organization.refetch()}>
            {t("organizations.retry")}
          </Button>
        </div>
      )}
    />
  )

  return (
    <div className="flex w-full min-w-0 flex-col gap-6">
      <SlideIn className="flex w-full min-w-0 shrink-0 flex-wrap items-center gap-x-3 gap-y-1.5">
        <h1 ref={heading} tabIndex={-1} className="min-w-0 flex-1 text-2xl font-semibold tracking-tight lg:flex-auto">
          {t("organizations.access.heading")}
        </h1>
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
                {t("organizations.projectAccess.allMembersHaveAccessToManagedProjects")}
              </p>
            )}
          </div>
        )}
      </SlideIn>
      {projectList.isPending ? (
        <OrganizationStatus loading />
      ) : projectList.isError ? (
        <OrganizationLoadError retry={() => void projectList.refetch()} />
      ) : table}
      {grantOpen && (
        <GrantProjectAccessDialog
          recipients={recipients}
          initialMemberId={memberFilter}
          initialProjectId={selectedProject?.public_id}
          close={() => setGrantOpen(false)}
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            const button = grantButton.current
            const focusTarget = button && !button.disabled ? button : heading.current
            focusTarget?.focus()
          }}
        />
      )}
    </div>
  )
}
