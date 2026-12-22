import { ApiError } from "./api-error"
import {
  canRecoverSession, clearToken, getAuthSnapshot, isTokenFresh, registerRefreshHandler,
  refreshTokenId, sessionId, setToken, type AuthSnapshot,
} from "./auth-store"

const LOCK_NAME = "sb0rka:auth-session"
const OPERATION_KEY = "sb0rka:refresh-operation"
const LOGOUT_KEY = "sb0rka:logout-pending"
const REFRESH_TIMEOUT_MS = 15_000
const RETRY_WINDOW_MS = 4 * 60_000
const RETRY_DELAYS_MS = [2_000, 5_000, 10_000, 20_000, 40_000, 60_000]

interface RefreshOperation {
  id: string
  tokenId: string | null
  startedAt: number
  attempt: number
  retryAt: number | null
  inFlightUntil?: number
  retriedOnline?: boolean
}

type RefreshReason = "scheduled" | "startup" | "unauthorized" | "retry" | "online"

interface LogoutIntent {
  id: string
  session: string | null
  expiresAt: number
}

let localLock = Promise.resolve()

export async function withAuthLock<T>(run: () => Promise<T>, signal?: AbortSignal): Promise<T> {
  if (navigator.locks) {
    return await navigator.locks.request(LOCK_NAME, { mode: "exclusive", signal }, run)
  }

  const pending = localLock.then(() => {
    signal?.throwIfAborted()
    return run()
  })
  localLock = pending.then(() => undefined, () => undefined)
  return pending
}

export async function withAuthTimeout<T>(
  timeout: number,
  run: (signal: AbortSignal) => Promise<T>,
  signal?: AbortSignal,
): Promise<T> {
  signal?.throwIfAborted()
  const controller = new AbortController()
  const abort = () => controller.abort(signal?.reason)
  signal?.addEventListener("abort", abort, { once: true })
  const timer = setTimeout(() => controller.abort(new DOMException("Authentication request timed out", "TimeoutError")), timeout)
  try {
    const result = await run(controller.signal)
    controller.signal.throwIfAborted()
    return result
  } catch (error) {
    // A fetch or body reader can reject without carrying the signal's abort reason.
    controller.signal.throwIfAborted()
    throw error
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener("abort", abort)
  }
}

function randomId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  return Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("")
}

function readStorage<T>(key: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null") as T | null
  } catch {
    return null
  }
}

export function requireSession(generation: number, signal?: AbortSignal): AuthSnapshot {
  signal?.throwIfAborted()
  const current = getAuthSnapshot()
  if (current.generation !== generation) throw new ApiError(401, "Session ended")
  signal?.throwIfAborted()
  return current
}

export function createAuthCoordinator(authBaseUrl: string) {
  let pending: {
    controller: AbortController
    promise: Promise<void>
    snapshot: AuthSnapshot
    reason: RefreshReason
  } | undefined
  let retryTimer: ReturnType<typeof setTimeout> | undefined

  function cancelRefresh(): void {
    const current = pending
    pending = undefined
    current?.controller.abort()
    clearTimeout(retryTimer)
  }

  function logoutDeadline(token: string | null): number {
    const intent = readStorage<LogoutIntent>(LOGOUT_KEY)
    return intent && intent.session === sessionId(token) ? intent.expiresAt : 0
  }

  function beginLogout(snapshot: AuthSnapshot): () => void {
    const intent: LogoutIntent = {
      id: randomId(),
      session: sessionId(snapshot.token),
      expiresAt: Date.now() + 60_000,
    }
    // Other tabs can cancel a refresh before this tab gets its turn at the lock.
    localStorage.setItem(LOGOUT_KEY, JSON.stringify(intent))
    cancelRefresh()
    return () => {
      if (readStorage<LogoutIntent>(LOGOUT_KEY)?.id === intent.id) localStorage.removeItem(LOGOUT_KEY)
      scheduleRetry()
    }
  }

  function forgetOperation(token: string | null): void {
    if (readStorage<RefreshOperation>(OPERATION_KEY)?.tokenId === refreshTokenId(token)) {
      localStorage.removeItem(OPERATION_KEY)
      clearTimeout(retryTimer)
    }
  }

  function saveOperation(operation: RefreshOperation): void {
    localStorage.setItem(OPERATION_KEY, JSON.stringify(operation))
    scheduleRetry()
  }

  function scheduleRetry(): void {
    clearTimeout(retryTimer)
    const operation = readStorage<RefreshOperation>(OPERATION_KEY)
    if (!operation?.retryAt) return
    const snapshot = getAuthSnapshot()
    if (operation.tokenId !== refreshTokenId(snapshot.token) || !canRecoverSession()) return
    const now = Date.now()
    const readyAt = Math.max(operation.retryAt, operation.inFlightUntil ?? 0, logoutDeadline(snapshot.token))
    if (Math.max(now, readyAt) >= operation.startedAt + RETRY_WINDOW_MS) return
    retryTimer = setTimeout(() => {
      void refresh(snapshot, "retry", operation).catch(() => {})
    }, Math.max(0, readyAt - now))
  }

  function retryable(error: unknown): boolean {
    if (error instanceof ApiError) return error.status === 408 || error.status === 429 || error.status >= 500
    return error instanceof TypeError || error instanceof SyntaxError ||
      (error instanceof DOMException && error.name === "TimeoutError")
  }

  async function refreshLocked(
    trigger: AuthSnapshot,
    reason: RefreshReason,
    signal?: AbortSignal,
    expectedOperation?: RefreshOperation,
    forLogout = false,
  ): Promise<void> {
    const current = requireSession(trigger.generation, signal)
    if (!canRecoverSession()) throw new ApiError(401, "Session ended")

    const tokenId = refreshTokenId(current.token)
    const stored = readStorage<RefreshOperation>(OPERATION_KEY)
    const previous = stored?.tokenId === tokenId ? stored : null
    const now = Date.now()
    if (expectedOperation && (
      !previous || previous.id !== expectedOperation.id || previous.attempt !== expectedOperation.attempt ||
      now >= previous.startedAt + RETRY_WINDOW_MS || (reason === "online" && previous.retriedOnline)
    )) return

    if (!forLogout && logoutDeadline(current.token) > now) {
      scheduleRetry()
      throw new ApiError(401, "Session ended")
    }
    if (
      (current.token !== trigger.token && isTokenFresh(current.token, 0)) ||
      ((reason === "scheduled" || reason === "startup") && isTokenFresh(current.token))
    ) return

    if (!forLogout && previous && (
      (previous.inFlightUntil ?? 0) > now ||
      (reason !== "online" && (previous.retryAt ?? 0) > now)
    )) {
      // The timer may have fired before the shared deadline, or joined another caller's refresh.
      scheduleRetry()
      throw new ApiError(503, "Session refresh is waiting to retry")
    }

    const attempt = (previous?.attempt ?? 0) + 1
    const delay = RETRY_DELAYS_MS[attempt - 1]
    // If this tab closes mid-request, another tab can retry the same operation.
    const operation: RefreshOperation = {
      id: previous?.id ?? randomId(),
      tokenId,
      startedAt: previous?.startedAt ?? now,
      attempt,
      retryAt: delay === undefined ? null : now + REFRESH_TIMEOUT_MS + delay,
      inFlightUntil: now + REFRESH_TIMEOUT_MS,
      retriedOnline: previous?.retriedOnline || reason === "online",
    }
    saveOperation(operation)

    let token: string
    try {
      token = await withAuthTimeout(REFRESH_TIMEOUT_MS, async (requestSignal) => {
        const response = await fetch(`${authBaseUrl}/auth/refresh`, {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json", "Idempotency-Key": operation.id },
          body: "{}",
          signal: requestSignal,
        })
        if (!response.ok) throw new ApiError(response.status, await response.text())
        const data: { access_token?: unknown } | null = await response.json()
        if (typeof data?.access_token !== "string" || !data.access_token) {
          throw new SyntaxError("Refresh response did not include an access token")
        }
        return data.access_token
      }, signal)
    } catch (error) {
      const active = requireSession(trigger.generation)
      const latest = readStorage<RefreshOperation>(OPERATION_KEY)
      if (active.token === current.token && latest?.id === operation.id && latest.attempt === attempt) {
        if (error instanceof ApiError && error.status === 401) {
          forgetOperation(current.token)
          if (!forLogout) clearToken(current)
        } else if (retryable(error) || signal?.aborted) {
          saveOperation({
            ...operation,
            inFlightUntil: undefined,
            retryAt: delay === undefined ? null : Date.now() + delay,
          })
        } else {
          forgetOperation(current.token)
        }
      }
      throw error
    }

    const active = requireSession(trigger.generation, signal)
    if (active.token !== current.token) return
    if (!forLogout && logoutDeadline(active.token) > Date.now()) throw new ApiError(401, "Session ended")
    // Publish before dropping the operation key so the next lock holder can see the new token.
    setToken(token, "refresh")
    forgetOperation(current.token)
  }

  function refresh(
    snapshot = getAuthSnapshot(),
    reason: RefreshReason = "startup",
    operation?: RefreshOperation,
  ): Promise<void> {
    if (pending?.snapshot.generation === snapshot.generation) {
      if (reason !== "unauthorized" || (pending.reason === reason && pending.snapshot.token === snapshot.token)) {
        return pending.promise
      }
      return pending.promise.then(() => {
        const active = requireSession(snapshot.generation)
        if (active.token === snapshot.token || !isTokenFresh(active.token, 0)) return refresh(snapshot, reason)
      })
    }
    const controller = new AbortController()
    const promise = withAuthLock(
      () => refreshLocked(snapshot, reason, controller.signal, operation),
      controller.signal,
    ).finally(() => {
      if (pending?.promise === promise) pending = undefined
    })
    pending = { controller, promise, snapshot, reason }
    return promise
  }

  window.addEventListener("auth-cleared", cancelRefresh)
  window.addEventListener("storage", (event) => {
    if (event.storageArea !== localStorage) return
    if (event.key === LOGOUT_KEY && logoutDeadline(getAuthSnapshot().token) > Date.now()) cancelRefresh()
    if (event.key === LOGOUT_KEY || event.key === OPERATION_KEY || event.key === null) scheduleRetry()
  })
  window.addEventListener("online", () => {
    const operation = readStorage<RefreshOperation>(OPERATION_KEY)
    if (operation && !operation.retriedOnline && Date.now() < operation.startedAt + RETRY_WINDOW_MS) {
      void refresh(getAuthSnapshot(), "online", operation).catch(() => {})
    }
  })

  registerRefreshHandler((snapshot) => refresh(snapshot, "scheduled"))
  scheduleRetry()
  return {
    refresh,
    refreshWhileLocked: (snapshot: AuthSnapshot, signal: AbortSignal | undefined, forLogout: boolean) =>
      refreshLocked(snapshot, "unauthorized", signal, undefined, forLogout),
    beginLogout,
    forgetOperation,
  }
}
