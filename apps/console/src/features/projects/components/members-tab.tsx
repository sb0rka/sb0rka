import { useState } from "react"
import { useTranslation } from "react-i18next"
import { Badge, Button, TabsContent } from "@sb0rka/ui"
import { useAuth } from "@/features/auth/auth-provider"
import { OrganizationStatus } from "@/features/organizations/components"
import { useOrganizationMembers } from "@/features/organizations/hooks"
import { OrganizationTable } from "@/features/organizations/organization-table"
import { formatDateTime } from "@/lib/format-date"
import type { ProjectResponse } from "../api"
import { useProjectMembers } from "../hooks"
import { projectMemberPermissions, projectRolesActorCanAssign } from "../project-member-roles"
import { useProjectMemberActions } from "../use-project-member-actions"
import { isOrganizationProject } from "../project-ownership"
import { AddProjectMemberDialog } from "./add-project-member-dialog"
import { ProjectRoleBadge } from "./project-role-badge"

export function MembersTab({ project }: { project: ProjectResponse }) {
  return (
    <TabsContent value="members" className="data-[state=inactive]:hidden">
      <ProjectMembers project={project} />
    </TabsContent>
  )
}

function ProjectMembers({ project }: { project: ProjectResponse }) {
  const { t } = useTranslation()
  const { user } = useAuth()
  const [adding, setAdding] = useState(false)
  const projectId = project.public_id
  const organizationId = isOrganizationProject(project) ? project.owner_subject_id : ""
  const roster = useProjectMembers(projectId)
  const organization = useOrganizationMembers(organizationId)
  const { busy, renderActions } = useProjectMemberActions(project)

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
  const identities = new Map(organizationMembers.map((member) => [member.user_id, member]))
  const candidates = organizationMembers.filter((member) => !memberIds.has(member.user_id))
  const actorRole = memberships.find((member) => member.subject_id === user?.id)?.role
  const canManage = actorRole === "owner" || actorRole === "admin"
  const canAdd = Boolean(organizationId) && canManage
  const roles = projectRolesActorCanAssign(actorRole)
  const getPermissions = projectMemberPermissions(memberships, user?.id)
  const rows = memberships.map((member) => ({ member, permissions: getPermissions(member) }))
  const hasActions = rows.some(({ permissions }) => permissions.canRevoke || permissions.editRoles.length > 0)

  return (
    <>
      <OrganizationTable
        label={t("tabs.members")}
        filter={(canAdd || organization.isError) && (
          <div className="flex flex-wrap items-center justify-end gap-3">
            {organization.isError && (
              <div className="mr-auto flex flex-wrap items-center gap-2 text-sm text-muted-foreground" role="status">
                {t("projects.members.organizationLoadError")}
                <Button size="sm" variant="outline" disabled={organization.isFetching} onClick={() => void organization.refetch()}>
                  {t("organizations.retry")}
                </Button>
              </div>
            )}
            {canAdd && (
              <Button disabled={!organization.isSuccess || busy} onClick={() => setAdding(true)}>
                {t("projects.members.add")}
              </Button>
            )}
          </div>
        )}
        headings={
          <>
            <th scope="col">{t("projects.members.account")}</th>
            <th scope="col" className="w-[34%] md:w-1/5">{t("projects.members.role")}</th>
            <th scope="col" className="hidden w-1/5 md:table-cell">{t("projects.members.addedAt")}</th>
            {hasActions && (
              <th scope="col" className="w-16">
                <span className="sr-only">{t("organizations.members.actions")}</span>
              </th>
            )}
          </>
        }
        emptyMessage={memberships.length === 0 ? t("projects.members.empty") : undefined}
      >
        {rows.map(({ member, permissions }) => {
          const isSelf = member.subject_id === user?.id
          const identity = isSelf ? user : identities.get(member.subject_id)
          const name = identity?.username || identity?.email || member.subject_id

          return (
            <tr key={member.subject_id}>
              <td>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="min-w-0 font-medium [overflow-wrap:anywhere]">{name}</span>
                  {isSelf && <Badge variant="inactive">{t("organizations.members.you")}</Badge>}
                </div>
                {identity?.email && identity.email !== name && (
                  <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">{identity.email}</p>
                )}
              </td>
              <td><ProjectRoleBadge role={member.role} /></td>
              <td className="hidden text-muted-foreground md:table-cell">{formatDateTime(member.created_at)}</td>
              {hasActions && (
                <td className="text-right">
                  {renderActions(member, name, permissions)}
                </td>
              )}
            </tr>
          )
        })}
      </OrganizationTable>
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
