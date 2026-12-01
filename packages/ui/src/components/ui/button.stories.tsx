import type { Meta, StoryObj } from "@storybook/react-vite"
import { Plus } from "lucide-react"
import { Button, buttonPressClass } from "./button"

const variants = [
  "default",
  "destructive",
  "delete",
  "outline",
  "secondary",
  "ghost",
  "link",
] as const

const sizes = ["sm", "default", "lg"] as const

const meta = {
  title: "Primitives/Button",
  component: Button,
  tags: ["autodocs"],
  args: {
    children: "Button",
    variant: "default",
    size: "default",
    type: "button",
  },
  argTypes: {
    variant: { control: "select", options: [...variants] },
    size: { control: "select", options: ["default", "sm", "lg", "icon"] },
  },
} satisfies Meta<typeof Button>

export default meta

type Story = StoryObj<typeof meta>

export const Default: Story = {}

export const Variants: Story = {
  render: () => (
    <div className="flex flex-wrap items-center gap-3">
      {variants.map((variant) => (
        <Button key={variant} type="button" variant={variant}>
          {variant}
        </Button>
      ))}
    </div>
  ),
}

export const Sizes: Story = {
  render: () => (
    <div className="flex flex-wrap items-center gap-3">
      {sizes.map((size) => (
        <Button key={size} type="button" size={size}>
          {size}
        </Button>
      ))}
      <Button type="button" size="icon" aria-label="Add">
        <Plus className="h-4 w-4" />
      </Button>
    </div>
  ),
}

export const Disabled: Story = {
  render: () => (
    <div className="flex flex-wrap items-center gap-3">
      {variants.map((variant) => (
        <Button key={variant} type="button" variant={variant} disabled>
          {variant}
        </Button>
      ))}
    </div>
  ),
}

export const AsChild: Story = {
  render: () => (
    <Button asChild>
      <a href="#button-link" onClick={(event) => event.preventDefault()}>
        Link
      </a>
    </Button>
  ),
}

export const PressableClass: Story = {
  render: () => (
    <div
      className={`${buttonPressClass} inline-flex h-9 items-center rounded-md border border-input px-4 text-sm`}
    >
      pressable
    </div>
  ),
}
