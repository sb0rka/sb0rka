import type { Meta, StoryObj } from "@storybook/react-vite"
import { Label } from "./label"
import { Textarea } from "./textarea"

const meta = {
  title: "Primitives/Textarea",
  component: Textarea,
  tags: ["autodocs"],
  args: {
    placeholder: "Describe the change",
  },
} satisfies Meta<typeof Textarea>

export default meta

type Story = StoryObj<typeof meta>

export const Default: Story = {
  render: (args) => (
    <div className="grid w-full max-w-sm gap-2">
      <Label htmlFor="notes">Notes</Label>
      <Textarea id="notes" {...args} />
    </div>
  ),
}

export const Disabled: Story = {
  args: { disabled: true, value: "Cannot edit" },
  render: (args) => (
    <div className="w-full max-w-sm">
      <Textarea {...args} />
    </div>
  ),
}
