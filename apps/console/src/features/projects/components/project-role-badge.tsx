import { useTranslation } from "react-i18next"
import { Badge } from "@sb0rka/ui"
import type { ProjectMember } from "../api"

export function ProjectRoleBadge({ role }: { role: ProjectMember["role"] }) {
  const { t } = useTranslation()
  return (
    <Badge className="max-w-full whitespace-normal [overflow-wrap:anywhere]">
      {t(`projects.members.roles.${role}`)}
    </Badge>
  )
}
