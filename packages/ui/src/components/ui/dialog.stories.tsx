import type { Meta, StoryObj } from "@storybook/react-vite"
import { Button } from "./button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "./dialog"

const meta = {
  title: "Primitives/Dialog",
  component: Dialog,
  tags: ["autodocs"],
} satisfies Meta<typeof Dialog>

export default meta

type Story = StoryObj<typeof meta>

function DialogBody({ hideCloseButton = false }: { hideCloseButton?: boolean }) {
  return (
    <DialogContent hideCloseButton={hideCloseButton}>
      <DialogHeader>
        <DialogTitle>Delete secret</DialogTitle>
        <DialogDescription>
          This removes the current version. Older versions stay available.
        </DialogDescription>
      </DialogHeader>
      <DialogFooter>
        <Button type="button" variant="outline">
          Cancel
        </Button>
        <Button type="button" variant="destructive">
          Delete
        </Button>
      </DialogFooter>
    </DialogContent>
  )
}

export const Trigger: Story = {
  render: () => (
    <Dialog>
      <DialogTrigger asChild>
        <Button type="button" variant="outline">
          Open dialog
        </Button>
      </DialogTrigger>
      <DialogBody />
    </Dialog>
  ),
}

export const Open: Story = {
  render: () => (
    <Dialog defaultOpen>
      <DialogBody />
    </Dialog>
  ),
}

export const WithoutCloseButton: Story = {
  render: () => (
    <Dialog defaultOpen>
      <DialogBody hideCloseButton />
    </Dialog>
  ),
}
