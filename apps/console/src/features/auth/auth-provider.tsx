import { createContext, useContext, useEffect, useState, useCallback, useRef } from "react"
import { Navigate, Outlet } from "react-router-dom"
import { useQueryClient } from "@tanstack/react-query"
import { ApiError } from "@/lib/api-client"
import { canRecoverSession, getToken, getAuthGeneration, type AuthClearedDetail } from "@/lib/auth-store"
import { bootstrapAuth, getOidcAuthRequestId } from "./api"
import type { User } from "./api"
import { userKeys } from "@/features/user/queries"
const AUTH_DEBUG = false

function authLog(message: string, meta?: Record<string, unknown>): void {
  if (!AUTH_DEBUG) return
  if (meta) {
    console.log(`[auth-provider] ${message}`, meta)
    return
  }
  console.log(`[auth-provider] ${message}`)
}

interface AuthState {
  isAuthenticated: boolean
  isLoading: boolean
  user: User | null
  redirectAfterSignIn: boolean
}

const AuthContext = createContext<AuthState & { consumeLoginRedirect: () => void }>({
  isAuthenticated: false,
  isLoading: true,
  user: null,
  redirectAfterSignIn: false,
  consumeLoginRedirect: () => {},
})

export function useAuth() {
  return useContext(AuthContext)
}

function isOrdinaryLoginLocation(): boolean {
  const { pathname, search } = window.location
  return pathname.replace(/\/+$/, "").toLowerCase() === "/login" &&
    !getOidcAuthRequestId(new URLSearchParams(search).get("return_to"))
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<AuthState>({
    isAuthenticated: false,
    isLoading: true,
    user: null,
    redirectAfterSignIn: false,
  })
  const qc = useQueryClient()
  const bootstrapRef = useRef<Promise<void> | null>(null)

  const consumeLoginRedirect = useCallback(() => {
    setState((prev) => prev.redirectAfterSignIn ? { ...prev, redirectAfterSignIn: false } : prev)
  }, [])

  const acceptUser = useCallback((user: User) => {
    const onLoginPage = isOrdinaryLoginLocation()
    setState((prev) => ({
      isAuthenticated: true,
      isLoading: false,
      user,
      redirectAfterSignIn: onLoginPage && prev.redirectAfterSignIn,
    }))
  }, [])

  const bootstrap = useCallback(async () => {
    if (bootstrapRef.current) return bootstrapRef.current

    const generation = getAuthGeneration()
    const run = (async () => {
      try {
        authLog("bootstrap run start")
        const user = await bootstrapAuth()
        if (generation !== getAuthGeneration()) return
        qc.setQueryData(userKeys.current, user)
        authLog("bootstrap success; setting authenticated state", { userId: user.id })
        acceptUser(user)
      } catch (err) {
        if (generation !== getAuthGeneration()) return
        if (err instanceof ApiError && err.status === 401) {
          authLog("bootstrap got 401; forcing logged-out state")
          setState({ isAuthenticated: false, isLoading: false, user: null, redirectAfterSignIn: false })
        } else {
          authLog("bootstrap non-401 error; keeping prior auth state", {
            errorType: err instanceof Error ? err.name : "unknown",
          })
          setState((prev) => (prev.isLoading ? { ...prev, isLoading: false } : prev))
        }
      }
    })()

    bootstrapRef.current = run
    void run.finally(() => {
      if (bootstrapRef.current === run) bootstrapRef.current = null
    })
    return run
  }, [acceptUser, qc])

  useEffect(() => {
    const reset = (event: Event) => {
      bootstrapRef.current = null
      const { sessionStarting } = (event as CustomEvent<AuthClearedDetail>).detail
      setState({ isAuthenticated: false, isLoading: sessionStarting, user: null, redirectAfterSignIn: false })
      void qc.cancelQueries()
      qc.clear()
    }
    function startSession(event: Event) {
      const { external, replaced } = (event as CustomEvent<{ external: boolean; replaced: boolean }>).detail
      if (replaced) {
        if (external && isOrdinaryLoginLocation()) {
          window.location.replace("/projects")
        } else {
          window.location.reload()
        }
        return
      }
      setState((prev) => ({
        isAuthenticated: false,
        isLoading: true,
        user: null,
        redirectAfterSignIn: external || (!prev.isLoading && !prev.isAuthenticated),
      }))
      const generation = getAuthGeneration()
      queueMicrotask(() => {
        if (generation === getAuthGeneration()) void bootstrap()
      })
    }
    window.addEventListener("auth-cleared", reset)
    window.addEventListener("auth-session-started", startSession)
    return () => {
      window.removeEventListener("auth-cleared", reset)
      window.removeEventListener("auth-session-started", startSession)
    }
  }, [bootstrap, qc])

  useEffect(() => {
    bootstrap()
  }, [bootstrap])

  useEffect(() => {
    function handleVisibility() {
      if (document.visibilityState === "visible" && canRecoverSession()) {
        bootstrap()
      }
    }
    document.addEventListener("visibilitychange", handleVisibility)
    return () => document.removeEventListener("visibilitychange", handleVisibility)
  }, [bootstrap])

  useEffect(() => {
    return qc.getQueryCache().subscribe((event) => {
      if (event.query.queryKey[0] !== userKeys.current[0] || event.query.queryKey.length !== 1) return

      if (event.type === "updated" && event.action.type === "success") {
        const user = event.query.state.data as User | undefined
        if (user) {
          authLog("queryCache user updated; syncing authenticated state", { userId: user.id })
          acceptUser(user)
        }
      }

      if (event.type === "removed") {
        // React Query may GC inactive queries; don't treat that as logout
        // while an access token is still present.
        if (!getToken()) {
          authLog("queryCache user removed and token missing; setting logged-out state")
          setState({ isAuthenticated: false, isLoading: false, user: null, redirectAfterSignIn: false })
        } else {
          authLog("queryCache user removed but token exists; ignoring removal")
        }
      }
    })
  }, [acceptUser, qc])

  return (
    <AuthContext.Provider value={{ ...state, consumeLoginRedirect }}>
      {children}
    </AuthContext.Provider>
  )
}

export function RequireAuth() {
  const { isAuthenticated, isLoading } = useAuth()

  if (isLoading) return null

  if (!isAuthenticated) return <Navigate to="/login" replace state={{ sessionRequired: true }} />

  return <Outlet />
}
