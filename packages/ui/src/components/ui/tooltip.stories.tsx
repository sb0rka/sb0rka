import type { Meta, StoryObj } from "@storybook/react-vite"
import { Button } from "./button"
import { Tooltip, TooltipContent, TooltipTrigger } from "./tooltip"

const meta = {
  title: "Primitives/Tooltip",
  component: Tooltip,
  tags: ["autodocs"],
} satisfies Meta<typeof Tooltip>

export default meta

type Story = StoryObj<typeof meta>

export const Open: Story = {
  render: () => (
    <div className="flex h-32 items-center">
      <Tooltip defaultOpen>
        <TooltipTrigger asChild>
          <Button type="button" variant="outline">
            Hover
          </Button>
        </TooltipTrigger>
        <TooltipContent>Shown while the trigger is hovered.</TooltipContent>
      </Tooltip>
    </div>
  ),
}

export const Sides: Story = {
  render: () => (
    <div className="flex h-40 items-center gap-8">
      {(["top", "right", "bottom", "left"] as const).map((side) => (
        <Tooltip key={side}>
          <TooltipTrigger asChild>
            <Button type="button" variant="outline">
              {side}
            </Button>
          </TooltipTrigger>
          <TooltipContent side={side}>{side}</TooltipContent>
        </Tooltip>
      ))}
    </div>
  ),
}
