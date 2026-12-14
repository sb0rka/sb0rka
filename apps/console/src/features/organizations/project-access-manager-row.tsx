import { useId, useRef } from "react"
import { useTranslation } from "react-i18next"
import { Button } from "@sb0rka/ui"
import type { AssignableProjectRole } from "@/features/projects/api"
import { OptionMenu, type MenuOption } from "./components"
import type { ProjectAccessRow } from "./use-project-access-edits"

type AccessChoice = AssignableProjectRole | "revoke" | ""

interface ProjectAccessManagerRowProps {
  row: ProjectAccessRow
  memberName: string
  dialogBusy: boolean
  saving: boolean
}

export function ProjectAccessManagerRow({
  row,
  memberName,
  dialogBusy,
  saving,
}: ProjectAccessManagerRowProps) {
  const { t } = useTranslation()
  const { project, roster, currentRole, roles, canRevoke, disabled, edit, chooseRole, undo } = row
  const rowHeading = useRef<HTMLHeadingElement>(null)
  const roleId = useId()
  const actionsDisabled = disabled || dialogBusy
  const stale = row.stale && !saving
  const revoking = edit?.role === null
  const noAccess = t("organizations.projectAccess.noAccess")
  const currentAccess = currentRole ? t(`projects.members.roles.${currentRole}`) : noAccess
  const from = edit?.originalRole ? t(`projects.members.roles.${edit.originalRole}`) : noAccess
  const options: MenuOption<AccessChoice>[] = [...roles].reverse().map((role) => ({
    value: role, label: t(`projects.members.roles.${role}`),
  }))
  // Restoring a protected role or no access only discards the draft.
  if (edit && !roles.some((role) => role === edit.originalRole)) {
    options.push({ value: "", label: from })
  }
  if (canRevoke || revoking) {
    options.push({
      value: "revoke",
      label: t("projects.members.revoke"),
      ariaLabel: t("projects.members.revokeFor", { name: memberName, project: project.name }),
      destructive: true,
    })
  }
  const to = edit?.role ? t(`projects.members.roles.${edit.role}`) : noAccess
  const showRoleMenu = options.length > 0
  const error = stale ? t("organizations.projectAccess.staleEdit")
    : edit?.errorKey && !saving ? t(edit.errorKey) : null

  return (
    <li className="col-span-full grid grid-cols-subgrid px-2 py-2 min-[500px]:py-3 [&>*]:col-span-full">
      <div className="grid min-w-0 grid-cols-subgrid items-center gap-y-1">
        <div className={edit ? "min-w-0" : "min-w-0 py-2"}>
          <h3
            ref={rowHeading}
            data-project-id={project.public_id}
            tabIndex={-1}
            className="text-sm font-medium [overflow-wrap:anywhere]"
          >
            {project.name}
          </h3>
          {edit && !stale && (
            <div role="status" className="text-xs text-muted-foreground">
              <span className="sr-only">{t("organizations.projectAccess.changeSummary", { project: project.name, from, to })}</span>
              <span aria-hidden>{t("organizations.projectAccess.currentRole", { role: from })}</span>
            </div>
          )}
        </div>
        {stale ? (
          <div className="flex items-center justify-between gap-2 max-[499px]:flex-wrap">
            {roster.isSuccess && <span className="text-sm text-muted-foreground">{currentAccess}</span>}
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-label={t("organizations.projectAccess.undoProject", { project: project.name })}
              disabled={dialogBusy}
              onClick={() => {
                undo()
                rowHeading.current?.focus()
              }}
            >
              {t("organizations.projectAccess.undo")}
            </Button>
          </div>
        ) : roster.isSuccess && (showRoleMenu ? (
          <OptionMenu<AccessChoice>
            id={roleId}
            label={t("organizations.projectAccess.projectRole", { project: project.name })}
            value={revoking ? "revoke" : edit?.role ?? roles.find((role) => role === currentRole) ?? ""}
            options={options}
            placeholder={currentAccess}
            disabled={actionsDisabled}
            onChange={(choice) => {
              if (choice === "") return undo()
              chooseRole(choice === "revoke" ? null : choice)
            }}
          />
        ) : (
          <p className="text-sm text-muted-foreground min-[500px]:pl-4">{currentAccess}</p>
        ))}
      </div>
      {roster.isError ? (
        <div className="mt-1.5 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <p role="status">{t("organizations.projectAccess.rosterError")}</p>
          <Button type="button" variant="outline" disabled={dialogBusy || roster.isFetching}
            onClick={() => void roster.refetch()}>
            {t("organizations.retry")}
          </Button>
        </div>
      ) : roster.isPending ? (
        <p role="status" className="mt-1.5 text-sm text-muted-foreground">{t("common.loading")}</p>
      ) : !edit && roles.length === 0 && (
        <p className="mt-1 text-xs text-muted-foreground">
          {t(canRevoke ? "organizations.projectAccess.roleProtected" : "organizations.projectAccess.readOnly")}
        </p>
      )}
      {error && roster.isSuccess && <p role="alert" className="mt-2 text-sm text-destructive">{error}</p>}
    </li>
  )
}
