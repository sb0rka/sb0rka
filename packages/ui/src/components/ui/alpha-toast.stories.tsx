import { useState, type ComponentProps } from "react"
import type { Meta, StoryObj } from "@storybook/react-vite"
import { AlphaToast } from "./alpha-toast"

const meta = {
  title: "Primitives/Alpha toast",
  component: AlphaToast,
  tags: ["autodocs"],
  args: {
    title: "Alpha",
    description: "This build is an early preview.",
    actionLabel: "Details",
    onAction: () => {},
  },
} satisfies Meta<typeof AlphaToast>

export default meta

type Story = StoryObj<typeof meta>

function Demo(props: ComponentProps<typeof AlphaToast>) {
  const [clicked, setClicked] = useState(false)
  return (
    <div className="max-w-md">
      <AlphaToast
        {...props}
        actionLabel={clicked ? "Sent" : props.actionLabel}
        onAction={() => {
          props.onAction()
          setClicked(true)
        }}
      />
    </div>
  )
}

export const Default: Story = {
  render: (args) => <Demo {...args} />,
}
