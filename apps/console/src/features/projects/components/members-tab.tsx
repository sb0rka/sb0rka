import { useState } from "react"
import { useTranslation } from "react-i18next"
import { Button, TabsContent } from "@sb0rka/ui"
import { useAuth } from "@/features/auth/auth-provider"
import { OrganizationStatus } from "@/features/organizations/components"
import { useOrganizationMembers } from "@/features/organizations/hooks"
import type { ProjectResponse } from "../api"
import { useProjectMemberActionsPending, useProjectMembers } from "../hooks"
import { projectRolesActorCanAssign } from "../project-member-roles"
import { isOrganizationProject } from "../project-ownership"
import { AddProjectMemberDialog } from "./add-project-member-dialog"
import { ProjectAccessTable } from "./project-access-table"

export function MembersTab({ project, isMobile }: { project: ProjectResponse; isMobile: boolean }) {
  return (
    <TabsContent value="members" className="data-[state=inactive]:hidden">
      <ProjectMembers project={project} isMobile={isMobile} />
    </TabsContent>
  )
}

function ProjectMembers({ project, isMobile }: { project: ProjectResponse; isMobile: boolean }) {
  const { t } = useTranslation()
  const { user } = useAuth()
  const [adding, setAdding] = useState(false)
  const [memberFilter, setMemberFilter] = useState("")
  const projectId = project.public_id
  const organizationId = isOrganizationProject(project) ? project.owner_subject_id : ""
  const roster = useProjectMembers(projectId)
  const organization = useOrganizationMembers(organizationId)
  const busy = useProjectMemberActionsPending(projectId)

  if (roster.isPending) return <OrganizationStatus loading />
  if (roster.isError) {
    return (
      <OrganizationStatus error action={
        <Button variant="outline" disabled={roster.isFetching} onClick={() => void roster.refetch()}>
          {t("organizations.retry")}
        </Button>
      }>
        {t("projects.members.loadError")}
      </OrganizationStatus>
    )
  }

  const memberships = roster.data.members
  const memberIds = new Set(memberships.map((member) => member.subject_id))
  const organizationMembers = organization.isSuccess ? organization.data.members : []
  const identities = new Map<string, { username?: string; email?: string }>(
    organizationMembers.map((member) => [member.user_id, member]),
  )
  if (user) identities.set(user.id, user)
  const candidates = organizationMembers.filter((member) => !memberIds.has(member.user_id))
  const actorRole = memberships.find((member) => member.subject_id === user?.id)?.role
  const canManage = actorRole === "owner" || actorRole === "admin"
  const canAdd = Boolean(organizationId) && canManage
  const roles = projectRolesActorCanAssign(actorRole)

  return (
    <>
      <ProjectAccessTable
        label={t("tabs.members")}
        rosters={[{ project, roster }]}
        identities={identities}
        userId={user?.id}
        memberFilter={memberFilter}
        onMemberFilterChange={setMemberFilter}
        actionsAboveFilters={isMobile && canAdd}
        toolbarActions={
          <>
            {organization.isError && (
              <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground" role="status">
                {t("projects.members.organizationLoadError")}
                <Button size="sm" variant="outline" disabled={organization.isFetching} onClick={() => void organization.refetch()}>
                  {t("organizations.retry")}
                </Button>
              </div>
            )}
            {canAdd && (
              <Button className="ml-auto" disabled={!organization.isSuccess || busy} onClick={() => setAdding(true)}>
                {t("organizations.projectAccess.grantShort")}
              </Button>
            )}
          </>
        }
      />
      {adding && (
        <AddProjectMemberDialog
          projectId={projectId}
          candidates={candidates}
          roles={roles}
          close={() => setAdding(false)}
        />
      )}
    </>
  )
}
