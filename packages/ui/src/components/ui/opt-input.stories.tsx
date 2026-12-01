import { useState } from "react"
import type { Meta, StoryObj } from "@storybook/react-vite"
import { OtpInput } from "./opt-input"

const meta = {
  title: "Primitives/OTP input",
  component: OtpInput,
  tags: ["autodocs"],
} satisfies Meta<typeof OtpInput>

export default meta

type Story = StoryObj<typeof meta>

function OtpDemo({
  length = 6,
  disabled = false,
  error = null,
}: {
  length?: number
  disabled?: boolean
  error?: string | null
}) {
  const [value, setValue] = useState<string[]>(() =>
    Array.from({ length }, () => ""),
  )

  return (
    <OtpInput
      length={length}
      value={value}
      onChange={setValue}
      disabled={disabled}
      error={error}
      autoFocus={false}
    />
  )
}

export const Default: Story = {
  args: { value: [], onChange: () => {} },
  render: () => <OtpDemo />,
}

export const Error: Story = {
  args: { value: [], onChange: () => {} },
  render: () => <OtpDemo error="Invalid code" />,
}

export const Disabled: Story = {
  args: { value: [], onChange: () => {} },
  render: () => <OtpDemo disabled />,
}
