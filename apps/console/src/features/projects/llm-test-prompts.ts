import type { TFunction } from "i18next"

export function pickLlmTestPrompt(t: TFunction, currentPrompt?: string): string {
  const prompts = t("models.dialog.testPrompts", { returnObjects: true }) as string[]
  const choices = prompts.filter((prompt) => prompt !== currentPrompt)
  return choices[Math.floor(Math.random() * choices.length)]
}
