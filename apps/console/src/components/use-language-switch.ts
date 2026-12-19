import { useTranslation } from "react-i18next"
import { getResolvedLanguage, languageStorageKey, type SupportedLanguage } from "@/lib/i18n"

export function useLanguageSwitch() {
  const { i18n, t } = useTranslation()
  const currentLanguage = getResolvedLanguage()
  const nextLanguage = currentLanguage === "ru" ? "en" : "ru"
  const switchLabel = t(nextLanguage === "en" ? "language.switchToEn" : "language.switchToRu")

  function setLanguage(language: SupportedLanguage) {
    if (language === currentLanguage) return
    window.localStorage.setItem(languageStorageKey, language)
    void i18n.changeLanguage(language)
  }

  function switchLanguage() {
    setLanguage(nextLanguage)
  }

  return { currentLanguage, nextLanguage, switchLabel, switchLanguage, setLanguage } as const
}
