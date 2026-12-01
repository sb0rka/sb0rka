import type { ReactNode } from "react"
import type { Meta, StoryObj } from "@storybook/react-vite"
import { Database, ExternalLink, House, Sparkles } from "lucide-react"
import { SidebarItem, SidebarUpgradeAction } from "./sidebar-item"

const meta = {
  title: "Primitives/Sidebar item",
  component: SidebarItem,
  tags: ["autodocs"],
} satisfies Meta<typeof SidebarItem>

export default meta

type Story = StoryObj<typeof meta>

function Nav({
  collapsed,
  children,
}: {
  collapsed: boolean
  children: ReactNode
}) {
  return (
    <nav
      className={
        collapsed
          ? "flex w-[60px] flex-col gap-1 px-[var(--sidebar-nav-pl)] [--sidebar-nav-pl:0.5rem]"
          : "flex w-[214px] flex-col gap-1 px-[var(--sidebar-nav-pl)] [--sidebar-nav-pl:1rem]"
      }
    >
      {children}
    </nav>
  )
}

export const Expanded: Story = {
  args: { icon: House, label: "Overview" },
  render: () => (
    <Nav collapsed={false}>
      <SidebarItem icon={House} label="Overview" active />
      <SidebarItem icon={Database} label="Data" />
      <SidebarItem icon={ExternalLink} label="Docs" external />
    </Nav>
  ),
}

export const Collapsed: Story = {
  args: { icon: House, label: "Overview" },
  render: () => (
    <Nav collapsed>
      <SidebarItem icon={House} label="Overview" active collapsed />
      <SidebarItem icon={Database} label="Data" collapsed />
      <SidebarItem icon={ExternalLink} label="Docs" external collapsed />
    </Nav>
  ),
}

export const Locked: Story = {
  args: { icon: Sparkles, label: "Models" },
  render: () => (
    <div className="flex gap-8">
      <Nav collapsed={false}>
        <SidebarItem
          icon={Sparkles}
          label="Models"
          locked
          lockedBadge="Pro"
          upgradeLabel="Upgrade"
        />
      </Nav>
      <Nav collapsed>
        <SidebarItem
          icon={Sparkles}
          label="Models"
          locked
          collapsed
          lockedBadge="Pro"
          upgradeLabel="Upgrade"
        />
      </Nav>
    </div>
  ),
}

export const UpgradeAction: Story = {
  args: { icon: Sparkles, label: "Models" },
  render: () => (
    <div className="flex flex-col items-start gap-3">
      <SidebarUpgradeAction label="Upgrade" onClick={() => {}} />
      <SidebarUpgradeAction label="Docs" href="https://sb0rka.ru" />
    </div>
  ),
}
