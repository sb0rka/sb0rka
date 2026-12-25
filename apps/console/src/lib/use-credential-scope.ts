import { useCallback, useLayoutEffect, useRef } from "react"
import { getAuthGeneration } from "./auth-store"

export function credentialAbort(): DOMException {
  return new DOMException("Aborted", "AbortError")
}

export function useCredentialScope(identity: string | null, onReset: () => void) {
  const generation = getAuthGeneration()
  const active = useRef<{ identity: string; generation: number; controller: AbortController } | null>(null)

  useLayoutEffect(() => {
    function invalidate() {
      active.current?.controller.abort()
      active.current = null
    }

    function onSessionChange() {
      invalidate()
      onReset()
    }

    onReset()
    if (identity !== null && getAuthGeneration() === generation) {
      active.current = { identity, generation, controller: new AbortController() }
    }
    window.addEventListener("auth-cleared", onSessionChange)
    return () => {
      window.removeEventListener("auth-cleared", onSessionChange)
      invalidate()
    }
  }, [generation, identity, onReset])

  const getSignal = useCallback(() => {
    const scope = active.current
    if (!scope || scope.identity !== identity || scope.generation !== generation ||
      getAuthGeneration() !== generation || scope.controller.signal.aborted) {
      throw credentialAbort()
    }
    return scope.controller.signal
  }, [generation, identity])

  const clear = useCallback(() => {
    const scope = active.current
    if (!scope || scope.identity !== identity || scope.generation !== generation) return
    scope.controller.abort()
    scope.controller = new AbortController()
    onReset()
  }, [generation, identity, onReset])

  return { getSignal, clear }
}

export function linkCredentialAbort(controller: AbortController, ...signals: AbortSignal[]) {
  const abort = () => controller.abort()
  for (const signal of signals) {
    if (signal.aborted) abort()
    else signal.addEventListener("abort", abort, { once: true })
  }
  return () => {
    for (const signal of signals) signal.removeEventListener("abort", abort)
  }
}
