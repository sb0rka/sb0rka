import type { Meta, StoryObj } from "@storybook/react-vite"
import { Database } from "lucide-react"
import { cn } from "../../lib/utils"
import {
  dividerClass,
  itemLabelClass,
  navIconClass,
  rowChromeClass,
  sidebarIconSlotClass,
} from "./sidebar-rail"

const meta = {
  title: "Primitives/Sidebar rail",
  tags: ["autodocs"],
} satisfies Meta

export default meta

type Story = StoryObj<typeof meta>

function Rail({ collapsed }: { collapsed: boolean }) {
  return (
    <div
      className={cn(
        "relative h-24 rounded-lg border border-border",
        collapsed
          ? "w-[60px] [--sidebar-nav-pl:0.5rem]"
          : "w-[214px] [--sidebar-nav-pl:1rem]",
      )}
    >
      <div className="relative h-9">
        <span className={cn(rowChromeClass(collapsed), "bg-muted")} />
        <span className={sidebarIconSlotClass}>
          <Database className={navIconClass} />
        </span>
        <span
          className={cn(
            itemLabelClass(collapsed),
            "absolute top-1/2 -translate-y-1/2 text-sm",
          )}
        >
          Data
        </span>
      </div>
      <div className={cn(dividerClass(collapsed), "top-12 bg-border")} />
    </div>
  )
}

export const Widths: Story = {
  render: () => (
    <div className="flex items-start gap-8">
      <Rail collapsed={false} />
      <Rail collapsed />
    </div>
  ),
}
