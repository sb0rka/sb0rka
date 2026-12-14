import { useId } from "react"
import { useTranslation } from "react-i18next"
import type { AssignableProjectRole } from "@/features/projects/api"
import { OptionMenu, type MenuOption } from "./components"
import type { ProjectAccessGrant } from "./use-project-access-grants"

export function ProjectAccessGrantRow({ row, busy }: { row: ProjectAccessGrant; busy: boolean }) {
  const { t } = useTranslation()
  const roleId = useId()
  const { project, roles, selection, disabled, selectRole } = row
  const options: MenuOption<AssignableProjectRole | "">[] = [...roles].reverse().map((role) => ({
    value: role,
    label: t("projects.members.roles." + role),
  }))
  if (selection) options.push({ value: "", label: t("organizations.projectAccess.clearRole") })

  return (
    <li className="col-span-full grid min-w-0 grid-cols-subgrid items-center gap-y-1.5 py-2.5">
      <h3 className="min-w-0 text-sm font-medium [overflow-wrap:anywhere]">{project.name}</h3>
      <OptionMenu
        id={roleId}
        label={t("organizations.projectAccess.projectRole", { project: project.name })}
        value={selection?.role ?? ""}
        options={options}
        placeholder={t("organizations.projectAccess.chooseRole")}
        wrapLabel
        disabled={disabled || busy}
        onChange={selectRole}
      />
      {selection?.errorKey && (
        <p className="col-span-full text-sm text-destructive">{t(selection.errorKey)}</p>
      )}
    </li>
  )
}
