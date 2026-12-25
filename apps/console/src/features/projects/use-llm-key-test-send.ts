import { useLayoutEffect, useRef, useState } from "react"
import { isAbortError } from "@/lib/clipboard"
import { linkCredentialAbort } from "@/lib/use-credential-scope"
import {
  LlmTestHttpError,
  sendLlmTestMessage,
  type LLMModel,
  type LlmTestMessageResponse,
} from "./api"

interface LlmKeyTestResult {
  model: LLMModel
  modelLabel: string
  response: LlmTestMessageResponse
}

export function useLlmKeyTestSend({
  baseUrl, resolveApiKey, getCredentialSignal, unavailableMessage, failureMessage,
}: {
  baseUrl?: string
  resolveApiKey: (signal: AbortSignal) => Promise<string>
  getCredentialSignal: () => AbortSignal
  unavailableMessage: string
  failureMessage: string
}) {
  const active = useRef<AbortController | null>(null)
  const [isPending, setIsPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [data, setData] = useState<LlmKeyTestResult | null>(null)

  useLayoutEffect(() => {
    setIsPending(false)
    setError(null)
    setData(null)
    return () => {
      active.current?.abort()
      active.current = null
    }
  }, [baseUrl, getCredentialSignal])

  async function send(model: LLMModel, message: string, modelLabel: string) {
    if (active.current) return
    if (!baseUrl) {
      setError(unavailableMessage)
      return
    }

    const controller = new AbortController()
    const { signal } = controller
    let unlink: (() => void) | undefined
    active.current = controller
    setIsPending(true)
    setError(null)
    setData(null)

    try {
      unlink = linkCredentialAbort(controller, getCredentialSignal())
      const apiKey = await resolveApiKey(signal)
      signal.throwIfAborted()
      const response = await sendLlmTestMessage({ baseUrl, apiKey, model: model.slug, message, signal })
      signal.throwIfAborted()
      setData({ model, modelLabel, response })
    } catch (error) {
      if (signal.aborted || isAbortError(error)) return
      setError(error instanceof LlmTestHttpError ? `${failureMessage} (HTTP ${error.status})` : failureMessage)
    } finally {
      unlink?.()
      if (active.current === controller) {
        active.current = null
        setIsPending(false)
      }
    }
  }

  return { send, isPending, error, isSuccess: data != null, data }
}
