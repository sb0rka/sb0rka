import type { Meta, StoryObj } from "@storybook/react-vite"
import { A11yLabelsProvider, useA11yLabels } from "./a11y-labels"
import { CloseButton } from "./ui/close-button"
import { ThemeToggle } from "./theme-toggle"

const meta = {
  title: "Providers/A11y labels",
  component: A11yLabelsProvider,
  tags: ["autodocs"],
} satisfies Meta<typeof A11yLabelsProvider>

export default meta

type Story = StoryObj<typeof meta>

function LabeledControls() {
  const labels = useA11yLabels()
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <CloseButton aria-label={labels.close} />
        <span className="text-sm text-muted-foreground">{labels.close}</span>
      </div>
      <div className="flex items-center gap-3">
        <ThemeToggle />
        <span className="text-sm text-muted-foreground">
          {labels.toggleTheme}
        </span>
      </div>
      <p className="text-sm text-muted-foreground">{labels.dismissToast}</p>
    </div>
  )
}

export const Defaults: Story = {
  args: { children: null },
  render: () => <LabeledControls />,
}

export const Custom: Story = {
  args: { children: null },
  render: () => (
    <A11yLabelsProvider
      labels={{
        close: "Закрыть",
        dismissToast: "Скрыть уведомление",
        toggleTheme: "Сменить тему",
      }}
    >
      <LabeledControls />
    </A11yLabelsProvider>
  ),
}
