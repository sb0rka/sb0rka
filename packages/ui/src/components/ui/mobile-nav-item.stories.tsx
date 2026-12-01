import type { Meta, StoryObj } from "@storybook/react-vite"
import { Database, House, Sparkles } from "lucide-react"
import { MobileNavItem } from "./mobile-nav-item"

const meta = {
  title: "Primitives/Mobile nav item",
  component: MobileNavItem,
  tags: ["autodocs"],
} satisfies Meta<typeof MobileNavItem>

export default meta

type Story = StoryObj<typeof meta>

export const Bar: Story = {
  args: { label: "Home" },
  render: () => (
    <div className="flex h-80 w-80 flex-col justify-end rounded-xl border border-border bg-muted p-2">
      <div className="grid grid-cols-3 gap-1">
        <MobileNavItem icon={House} label="Home" active />
        <MobileNavItem icon={Database} label="Data" />
        <MobileNavItem
          icon={Sparkles}
          label="Models"
          locked
          lockedBadge="Pro"
          upgradeLabel="Upgrade"
        />
      </div>
    </div>
  ),
}
