import { useTranslation } from "react-i18next"
import { Badge } from "@sb0rka/ui"
import type { ProjectMember } from "../api"

export function ProjectRoleBadge({ role, nowrap = false }: { role: ProjectMember["role"]; nowrap?: boolean }) {
  const { t } = useTranslation()
  const label = t(`projects.members.roles.${role}`)
  return (
    <Badge title={nowrap ? label : undefined} className={nowrap
      ? "min-w-0 max-w-full"
      : "max-w-full whitespace-normal [overflow-wrap:anywhere]"}>
      {nowrap ? <span className="truncate">{label}</span> : label}
    </Badge>
  )
}
