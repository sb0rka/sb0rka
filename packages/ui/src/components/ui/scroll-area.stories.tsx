import type { Meta, StoryObj } from "@storybook/react-vite"
import { ScrollArea } from "./scroll-area"

const meta = {
  title: "Primitives/Scroll area",
  component: ScrollArea,
  tags: ["autodocs"],
} satisfies Meta<typeof ScrollArea>

export default meta

type Story = StoryObj<typeof meta>

export const Vertical: Story = {
  render: () => (
    <ScrollArea className="h-48 w-64 rounded-md border border-border">
      <div className="flex flex-col gap-2 p-4">
        {Array.from({ length: 20 }, (_, index) => (
          <p key={index} className="text-sm">
            Row {index + 1}
          </p>
        ))}
      </div>
    </ScrollArea>
  ),
}
