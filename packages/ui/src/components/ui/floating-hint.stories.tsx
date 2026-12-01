import type { Meta, StoryObj } from "@storybook/react-vite"
import { FloatingHint } from "./floating-hint"
import { Input } from "./input"

const meta = {
  title: "Primitives/Floating hint",
  component: FloatingHint,
  tags: ["autodocs"],
  args: {
    message: "Required",
  },
} satisfies Meta<typeof FloatingHint>

export default meta

type Story = StoryObj<typeof meta>

export const Placements: Story = {
  render: () => (
    <div className="grid max-w-xl gap-16 pt-10">
      {(["top", "bottom"] as const).map((placement) => (
        <div key={placement} className="flex gap-8">
          {(["start", "center", "end"] as const).map((align) => (
            <div key={align} className="relative w-40">
              <Input placeholder={`${placement} ${align}`} readOnly />
              <FloatingHint
                message={`${placement} / ${align}`}
                placement={placement}
                align={align}
              />
            </div>
          ))}
        </div>
      ))}
    </div>
  ),
}

export const Empty: Story = {
  args: { message: null },
  render: (args) => (
    <div className="relative w-64">
      <Input placeholder="No hint" readOnly />
      <FloatingHint {...args} />
    </div>
  ),
}
