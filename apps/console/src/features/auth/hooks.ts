import { useCallback, useLayoutEffect, useRef, useState } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useLocation, useNavigate } from "react-router-dom"
import { getAuthGeneration, getToken } from "@/lib/auth-store"
import { isAbortError } from "@/lib/clipboard"
import { credentialAbort } from "@/lib/use-credential-scope"
import { userKeys } from "@/features/user/queries"
import { login, signup, logout, LoginProfileError } from "./api"
import type { LoginCredentials, LoginSession, SignupData, User } from "./api"

function useAuthSubmission() {
  const location = useLocation()
  const route = useRef<AbortController | null>(null)
  const active = useRef<AbortSignal | null>(null)
  const [isPending, setIsPending] = useState(false)
  const [error, setError] = useState<unknown>(null)
  useLayoutEffect(() => {
    const controller = new AbortController()
    route.current = controller
    setIsPending(false)
    setError(null)
    return () => {
      controller.abort()
      if (route.current === controller) route.current = null
    }
  }, [location.key])
  return { route, active, isPending, setIsPending, error, setError }
}

async function publishLogin(
  client: ReturnType<typeof useQueryClient>,
  { user, generation }: LoginSession,
) {
  function assertCurrent() {
    if (!getToken() || generation !== getAuthGeneration()) throw credentialAbort()
  }

  assertCurrent()
  await client.cancelQueries({ queryKey: userKeys.current, exact: true })
  assertCurrent()
  client.setQueryData(userKeys.current, user)
}

export function useLogin(onLoginSuccess?: (user: User) => void | Promise<void>) {
  const qc = useQueryClient()
  const navigate = useNavigate()
  const { route, active, isPending, setIsPending, error, setError } = useAuthSubmission()

  const mutateAsync = useCallback(async (credentials: LoginCredentials) => {
    const signal = route.current?.signal
    if (!signal || active.current === signal) return
    const started = getAuthGeneration()
    active.current = signal
    setIsPending(true)
    setError(null)
    let generation = started
    try {
      const session = await login(credentials, signal)
      generation = session.generation
      await publishLogin(qc, session)
      if (signal.aborted || generation !== getAuthGeneration()) return
      if (onLoginSuccess) await onLoginSuccess(session.user)
      else navigate("/projects", { replace: true })
      return session.user
    } catch (error) {
      if (error instanceof LoginProfileError) generation = error.generation
      if (signal.aborted || generation !== getAuthGeneration() || isAbortError(error)) return
      setError(error instanceof LoginProfileError ? error.cause : error)
      throw error
    } finally {
      if (active.current === signal) {
        active.current = null
        if (!signal.aborted) setIsPending(false)
      }
    }
  }, [active, navigate, onLoginSuccess, qc, route, setError, setIsPending])

  const mutate = useCallback((credentials: LoginCredentials) => {
    void mutateAsync(credentials).catch(() => undefined)
  }, [mutateAsync])

  return { mutate, mutateAsync, isPending, error }
}

export function useSignup() {
  const qc = useQueryClient()
  const navigate = useNavigate()
  const { route, active, isPending, setIsPending, error, setError } = useAuthSubmission()

  function mutate(data: SignupData, options?: { onError?: (error: unknown) => void }) {
    const signal = route.current?.signal
    if (!signal || active.current === signal) return
    const started = getAuthGeneration()
    active.current = signal
    setIsPending(true)
    setError(null)

    void (async () => {
      try {
        await signup(data, signal)
      } catch (error) {
        if (!signal.aborted && started === getAuthGeneration()) {
          setError(error)
          options?.onError?.(error)
        }
        return
      }

      if (signal.aborted || started !== getAuthGeneration()) return
      let generation = started
      try {
        const session = await login({
          login: data.email.includes("@") ? data.email : data.username,
          password: data.password,
        }, signal)
        generation = session.generation
        await publishLogin(qc, session)
        if (!signal.aborted && generation === getAuthGeneration()) {
          navigate("/projects", { replace: true })
        }
      } catch (error) {
        if (error instanceof LoginProfileError) generation = error.generation
        if (signal.aborted || isAbortError(error) || generation !== getAuthGeneration()) return
        navigate("/login", { replace: true })
      }
    })().finally(() => {
      if (active.current === signal) {
        active.current = null
        if (!signal.aborted) setIsPending(false)
      }
    })
  }

  return { mutate, isPending, error }
}

export function useLogout() {
  const navigate = useNavigate()

  return useMutation({
    mutationFn: logout,
    onSettled: () => {
      if (!getToken()) navigate("/login", { replace: true })
    },
  })
}
