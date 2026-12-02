import { Fragment, type ComponentType } from "react"
import { Link } from "react-router-dom"
import { useTranslation } from "react-i18next"
import { PanelLeft } from "lucide-react"
import {
  buttonPressClass,
  cn,
  dividerClass,
  itemLabelClass,
  navIconClass,
  rowChromeClass,
  Separator,
  sidebarIconSlotClass,
  SidebarItem,
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@sb0rka/ui"
import { SidebarLogo } from "./sidebar-logo"

export interface SectionNavItem {
  labelKey: string
  href: string
  icon: ComponentType<{ className?: string }>
  isActive: boolean
  iconClassName?: string
  dividerBefore?: boolean
  soonBadge?: string
}

export interface SidebarCollapseProps {
  collapsed?: boolean
  onToggleCollapsed?: () => void
}

const soonBadgeClass =
  "pointer-events-none whitespace-nowrap rounded-full border border-border bg-transparent px-1 text-[10px] font-medium leading-4 text-muted-foreground"

function SoonNavItem({
  icon: Icon,
  label,
  soonBadge,
  collapsed,
}: {
  icon: ComponentType<{ className?: string }>
  label: string
  soonBadge: string
  collapsed: boolean
}) {
  const item = (
    <div
      className="relative block h-9 w-full cursor-default rounded-lg text-sm font-medium text-muted-foreground"
      aria-disabled="true"
    >
      <span className={sidebarIconSlotClass} aria-hidden>
        <Icon className={cn(navIconClass, "opacity-40")} />
      </span>
      <span
        className={cn(
          itemLabelClass(collapsed),
          "absolute top-1/2 -translate-y-1/2",
          !collapsed && "opacity-40",
        )}
      >
        {label}
      </span>
      <span className="sr-only">, {soonBadge}</span>
      <span
        aria-hidden
        className={cn(
          soonBadgeClass,
          "absolute -right-2.5 top-1/2 -translate-y-1/2 transition-opacity duration-[400ms] ease-out",
          collapsed ? "opacity-0" : "opacity-100",
        )}
      >
        {soonBadge}
      </span>
    </div>
  )

  if (!collapsed) return item

  return (
    <TooltipProvider delayDuration={300}>
      <Tooltip>
        <TooltipTrigger asChild>{item}</TooltipTrigger>
        <TooltipContent side="right" sideOffset={8} className="flex items-center gap-2">
          <span className="font-medium">{label}</span>
          <span className={soonBadgeClass}>{soonBadge}</span>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  )
}

export function SectionSidebar({
  items,
  collapsed = false,
  onToggleCollapsed,
}: SidebarCollapseProps & { items: SectionNavItem[] }) {
  const { t } = useTranslation()
  return (
    <aside
      className={cn(
        "relative flex h-full shrink-0 flex-col justify-between overflow-hidden bg-[var(--sidebar-bg)] transition-[width] duration-[400ms] ease-out",
        collapsed ? "w-[60px] [--sidebar-nav-pl:0.5rem]" : "w-[214px] [--sidebar-nav-pl:1rem]",
      )}
    >
      <div
        className="pointer-events-none absolute bottom-0 right-0 top-[var(--app-header-height)] w-px bg-border"
        aria-hidden
      />
      <div className="flex flex-col gap-2">
        <SidebarLogo collapsed={collapsed} />
        <nav className="flex flex-col gap-3 px-[var(--sidebar-nav-pl)]">
          {items.map((item) => {
            const label = t(item.labelKey)
            return (
              <Fragment key={item.href}>
                {item.dividerBefore && (
                  <div className="relative h-px w-full">
                    <Separator className={dividerClass(collapsed)} />
                  </div>
                )}
                {item.soonBadge ? (
                  <SoonNavItem
                    icon={item.icon}
                    label={label}
                    soonBadge={item.soonBadge}
                    collapsed={collapsed}
                  />
                ) : (
                  <SidebarItem
                    asChild
                    icon={item.icon}
                    iconClassName={item.iconClassName}
                    label={label}
                    active={item.isActive}
                    collapsed={collapsed}
                  >
                    <Link to={item.href} aria-current={item.isActive ? "page" : undefined} />
                  </SidebarItem>
                )}
              </Fragment>
            )
          })}
        </nav>
      </div>

      <div className="flex flex-col gap-3 px-[var(--sidebar-nav-pl)] py-4">
        <div className="relative h-px w-full">
          <Separator className={dividerClass(collapsed)} />
        </div>
        <button
          type="button"
          onClick={onToggleCollapsed}
          className={cn(
            "group relative block h-9 w-full rounded-lg text-muted-foreground hover:text-foreground",
            buttonPressClass,
          )}
          aria-label={collapsed ? t("nav.expandSidebar") : t("nav.collapseSidebar")}
        >
          <span
            className={cn(rowChromeClass(collapsed), "group-hover:bg-muted/50")}
            aria-hidden
          />
          <span className={sidebarIconSlotClass}>
            <PanelLeft className={navIconClass} />
          </span>
        </button>
      </div>
    </aside>
  )
}
