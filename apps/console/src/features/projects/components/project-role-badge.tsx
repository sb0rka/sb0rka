import { useTranslation } from "react-i18next"
import { Badge } from "@sb0rka/ui"
import type { ProjectMember } from "../api"

export function ProjectRoleBadge({ role, nowrap = false }: { role: ProjectMember["role"]; nowrap?: boolean }) {
  const { t } = useTranslation()
  return (
    <Badge className={nowrap
      ? "shrink-0 whitespace-nowrap"
      : "max-w-full whitespace-normal [overflow-wrap:anywhere]"}>
      {t(`projects.members.roles.${role}`)}
    </Badge>
  )
}
