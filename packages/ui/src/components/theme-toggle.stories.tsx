import type { Meta, StoryObj } from "@storybook/react-vite"
import { useTheme } from "./theme-provider"
import { ThemeToggle } from "./theme-toggle"

const meta = {
  title: "App/Theme toggle",
  component: ThemeToggle,
  tags: ["autodocs"],
} satisfies Meta<typeof ThemeToggle>

export default meta

type Story = StoryObj<typeof meta>

function Readout() {
  const { theme, resolvedAppearance } = useTheme()
  return (
    <div className="flex items-center gap-4">
      <ThemeToggle />
      <p className="text-sm">
        {theme} ({resolvedAppearance})
      </p>
    </div>
  )
}

export const Default: Story = {
  render: () => <Readout />,
}
