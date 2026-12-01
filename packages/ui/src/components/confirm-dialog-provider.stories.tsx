import { useState } from "react"
import type { Meta, StoryObj } from "@storybook/react-vite"
import {
  ConfirmDialogProvider,
  useConfirmDialog,
} from "./confirm-dialog-provider"
import { Button } from "./ui/button"

const meta = {
  title: "Providers/Confirm dialog",
  component: ConfirmDialogProvider,
  tags: ["autodocs"],
} satisfies Meta<typeof ConfirmDialogProvider>

export default meta

type Story = StoryObj<typeof meta>

function Ask() {
  const confirm = useConfirmDialog()
  const [result, setResult] = useState("No answer yet")

  return (
    <div className="flex flex-col items-start gap-4">
      <div className="flex flex-wrap gap-3">
        <Button
          type="button"
          variant="destructive"
          onClick={async () => {
            const ok = await confirm({
              title: "Delete secret?",
              description: "This removes the current version.",
              confirmText: "Delete",
              confirmVariant: "destructive",
            })
            setResult(ok ? "Confirmed" : "Cancelled")
          }}
        >
          Confirm
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={async () => {
            const ok = await confirm({
              title: "Type the name to delete",
              strongConfirmValue: "billing",
              confirmText: "Delete",
              confirmVariant: "destructive",
            })
            setResult(ok ? "Strong confirm" : "Cancelled")
          }}
        >
          Strong confirm
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">{result}</p>
    </div>
  )
}

export const Interactive: Story = {
  args: { children: null },
  render: () => <Ask />,
}
