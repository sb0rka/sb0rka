import { useMemo } from "react"
import { useTranslation } from "react-i18next"
import type { LLMModel } from "./api"
import { compareModelPrices, LLM_TEST_DEFAULT_SORT, modelCurrency } from "./models-utils"

export function useLlmTestModels(models: LLMModel[], selectedId: string | null) {
  const { i18n } = useTranslation()
  const currency = modelCurrency(i18n.language)
  const testableModels = useMemo(() => models.filter((model) => Boolean(model.slug)), [models])
  const defaultModel = useMemo(() => {
    let cheapest: LLMModel | undefined
    for (const model of testableModels) {
      if (!cheapest || compareModelPrices(model, cheapest, currency, LLM_TEST_DEFAULT_SORT) < 0) {
        cheapest = model
      }
    }
    return cheapest
  }, [testableModels, currency])

  const activeTestModel = testableModels.find((model) => model.id === selectedId) ?? defaultModel
  return { testableModels, activeTestModel }
}
