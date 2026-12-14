import { useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { Button } from "@sb0rka/ui"
import { SlideIn } from "@/components/motion/page-entrance"
import { ProjectAccessTable } from "@/features/projects/components/project-access-table"
import { useProjectRosters, useProjects } from "@/features/projects/hooks"
import { OptionMenu, OrganizationLoadError, OrganizationStatus } from "./components"
import { useOrganizationMembers } from "./hooks"
import { ManageProjectAccessDialog } from "./manage-project-access-dialog"
import { canManageProjectAccess } from "./project-access-eligibility"

const projectFilterId = "organization-access-project"

export function OrganizationAccess({ id, userId }: { id: string; userId: string }) {
  const { t } = useTranslation()
  const [projectFilter, setProjectFilter] = useState("")
  const [memberFilter, setMemberFilter] = useState("")
  const [manageOpen, setManageOpen] = useState(false)
  const heading = useRef<HTMLHeadingElement>(null)
  const manageButton = useRef<HTMLButtonElement>(null)
  const projectList = useProjects()
  const projects = projectList.data?.projects.filter((project) => project.owner_subject_id === id) ?? []
  const organization = useOrganizationMembers(projects.length > 0 ? id : "")
  const rosterQueries = useProjectRosters(projects.map((project) => project.public_id))
  const rosters = projects.map((project, index) => ({ project, roster: rosterQueries[index] }))
  const canManage = rosterQueries.some((roster) => canManageProjectAccess(roster, userId))

  const identities = new Map(
    organization.data?.members.map((member) => [member.user_id, member]),
  )
  const selectedProject = projects.find((project) => project.public_id === projectFilter)
  const table = (
    <ProjectAccessTable
      label={t("organizations.access.heading")}
      rosters={rosters}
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
      {projectList.isPending ? (
        <OrganizationStatus loading />
      ) : projectList.isError ? (
        <OrganizationLoadError retry={() => void projectList.refetch()} />
      ) : table}
      {manageOpen && (
        <ManageProjectAccessDialog
          organization={organization}
          rosters={rosters}
          actorId={userId}
          initialMemberId={memberFilter}
          preferredProjectId={selectedProject?.public_id}
          close={() => setManageOpen(false)}
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            const button = manageButton.current
            const focusTarget = button && !button.disabled ? button : heading.current
            focusTarget?.focus()
          }}
        />
      )}
    </div>
  )
}
