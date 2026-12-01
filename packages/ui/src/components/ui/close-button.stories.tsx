import type { Meta, StoryObj } from "@storybook/react-vite"
import { CloseButton } from "./close-button"

const meta = {
  title: "Primitives/Close button",
  component: CloseButton,
  tags: ["autodocs"],
  args: {
    "aria-label": "Close",
  },
} satisfies Meta<typeof CloseButton>

export default meta

type Story = StoryObj<typeof meta>

export const Default: Story = {}

export const Disabled: Story = {
  args: { disabled: true },
}
