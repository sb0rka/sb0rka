import type { Meta, StoryObj } from "@storybook/react-vite"
import {
  SborkaLogo,
  SborkaLogoMark,
  SborkaLogoWordmark,
  SborkaLogoWordmarkText,
} from "./logo"

const meta = {
  title: "App/Logo",
  component: SborkaLogo,
  tags: ["autodocs"],
} satisfies Meta<typeof SborkaLogo>

export default meta

type Story = StoryObj<typeof meta>

export const All: Story = {
  render: () => (
    <div className="flex flex-col items-start gap-6">
      <SborkaLogo />
      <SborkaLogoMark />
      <SborkaLogoWordmark />
      <SborkaLogoWordmarkText />
    </div>
  ),
}
