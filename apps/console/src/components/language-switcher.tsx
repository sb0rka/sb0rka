import { useTranslation } from "react-i18next"
import { LanguageSwitcher as LanguageSwitcherButton } from "@sb0rka/ui"
import type { SupportedLanguage } from "@/lib/i18n"
import { useLanguageSwitch } from "./use-language-switch"

const LANG_INDEX: Record<SupportedLanguage, number> = {
  en: 0,
  ru: 1,
}

export function LanguageSwitcher() {
  const { t } = useTranslation()
  const { currentLanguage, nextLanguage, switchLanguage, switchLabel } = useLanguageSwitch()

  return (
    <LanguageSwitcherButton
      language={currentLanguage}
      nextLanguage={nextLanguage}
      languageOrder={LANG_INDEX}
      onToggle={switchLanguage}
      ariaLabel={switchLabel}
      title={`${t("language.label")}: ${t(`language.${nextLanguage}`)}`}
    />
  )
}
