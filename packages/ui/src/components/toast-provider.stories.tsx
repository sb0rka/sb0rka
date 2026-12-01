import type { Meta, StoryObj } from "@storybook/react-vite"
import { AlphaToast } from "./ui/alpha-toast"
import { Button } from "./ui/button"
import { ToastPinned, ToastProvider, useToast } from "./toast-provider"

const meta = {
  title: "Providers/Toast",
  component: ToastProvider,
  tags: ["autodocs"],
} satisfies Meta<typeof ToastProvider>

export default meta

type Story = StoryObj<typeof meta>

function Triggers() {
  const { showSuccess, showWarning, showError } = useToast()
  return (
    <div className="flex flex-wrap gap-3">
      <Button type="button" onClick={() => showSuccess("Saved")}>
        Success
      </Button>
      <Button
        type="button"
        variant="outline"
        onClick={() => showWarning("Check the limit")}
      >
        Warning
      </Button>
      <Button
        type="button"
        variant="destructive"
        onClick={() => showError("Request failed")}
      >
        Error
      </Button>
    </div>
  )
}

export const Messages: Story = {
  args: { children: null },
  render: () => <Triggers />,
}

export const Pinned: Story = {
  args: { children: null },
  render: () => (
    <>
      <p className="max-w-sm text-sm text-muted-foreground">
        The pinned slot sits under the toast stack.
      </p>
      <ToastPinned>
        <AlphaToast
          title="Alpha"
          description="Pinned under floating toasts."
          actionLabel="Details"
          onAction={() => {}}
        />
      </ToastPinned>
    </>
  ),
}
