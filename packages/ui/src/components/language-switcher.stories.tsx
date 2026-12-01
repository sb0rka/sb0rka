import { useState } from "react"
import type { Meta, StoryObj } from "@storybook/react-vite"
import { LanguageSwitcher } from "./language-switcher"

const meta = {
  title: "App/Language switcher",
  component: LanguageSwitcher,
  tags: ["autodocs"],
} satisfies Meta<typeof LanguageSwitcher>

export default meta

type Story = StoryObj<typeof meta>

// The switcher is controlled by props, so this story owns the language.
const order = { en: 0, ru: 1 }

type Lang = keyof typeof order

function Switcher() {
  const [language, setLanguage] = useState<Lang>("en")
  const nextLanguage: Lang = language === "en" ? "ru" : "en"

  return (
    <LanguageSwitcher
      language={language}
      nextLanguage={nextLanguage}
      languageOrder={order}
      onToggle={() => setLanguage(nextLanguage)}
      ariaLabel="Switch language"
      title={language}
    />
  )
}

export const Toggle: Story = {
  args: {
    language: "en",
    nextLanguage: "ru",
    languageOrder: order,
    onToggle: () => {},
    ariaLabel: "Switch language",
  },
  render: () => <Switcher />,
}
