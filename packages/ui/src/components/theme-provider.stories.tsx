import type { Meta, StoryObj } from "@storybook/react-vite"
import { ThemeProvider, useTheme } from "./theme-provider"

const meta = {
  title: "Providers/Theme",
  component: ThemeProvider,
  tags: ["autodocs"],
} satisfies Meta<typeof ThemeProvider>

export default meta

type Story = StoryObj<typeof meta>

function Readout() {
  const { theme, resolvedAppearance } = useTheme()
  return (
    <p className="text-sm">
      Toolbar theme: {theme}. Resolved: {resolvedAppearance}.
    </p>
  )
}

export const FromToolbar: Story = {
  args: { children: null },
  render: () => <Readout />,
}
