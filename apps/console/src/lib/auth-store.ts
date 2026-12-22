const STORAGE_KEY = "access_token"
const REFRESH_MARGIN_MS = 30_000

export interface AuthSnapshot {
  token: string | null
  generation: number
}

export interface AuthClearedDetail {
  sessionStarting: boolean
}

let generation = 0
let accessToken = localStorage.getItem(STORAGE_KEY)
let allowCookieRecovery = true
let refreshTimer: ReturnType<typeof setTimeout> | undefined
let onRefresh: ((snapshot: AuthSnapshot) => Promise<void>) | undefined

export function tokenClaims(token: string | null): { sid?: string; sub?: string; jti?: string; exp?: number } {
  try {
    const payload = token?.split(".")[1]
    if (!payload) return {}
    return JSON.parse(atob(payload.replace(/-/g, "+").replace(/_/g, "/"))) ?? {}
  } catch {
    return {}
  }
}

export function refreshTokenId(token: string | null): string | null {
  if (!token) return null
  const { jti, sub, exp } = tokenClaims(token)
  return jti ?? JSON.stringify([sub, exp])
}

export function sessionId(token: string | null): string | null {
  if (!token) return null
  const { sid, sub } = tokenClaims(token)
  return sid ?? sub ?? token
}

export function isTokenFresh(token: string | null, margin = REFRESH_MARGIN_MS): boolean {
  const { exp } = tokenClaims(token)
  return typeof exp === "number" && exp * 1000 > Date.now() + margin
}

function scheduleRefresh(): void {
  clearTimeout(refreshTimer)
  const { exp } = tokenClaims(accessToken)
  if (typeof exp !== "number" || !onRefresh) return
  const delay = exp * 1000 - Date.now() - REFRESH_MARGIN_MS
  if (delay <= 0) return

  const snapshot = { token: accessToken, generation }
  refreshTimer = setTimeout(() => {
    void onRefresh?.(snapshot).catch(() => {
      // The coordinator schedules recovery for transient failures.
    })
  }, delay)
}

function applyToken(token: string | null, source: "external" | "login" | "refresh" | "clear"): void {
  const previous = accessToken
  if (token === previous && source !== "clear" && source !== "login") return

  const replaced = previous !== null && token !== null && sessionId(previous) !== sessionId(token)
  const invalidated = token === null || replaced || source === "login" || (source === "external" && previous === null)
  accessToken = token
  allowCookieRecovery = token !== null
  if (invalidated) generation++
  scheduleRefresh()
  if (invalidated) {
    window.dispatchEvent(new CustomEvent<AuthClearedDetail>("auth-cleared", {
      detail: { sessionStarting: token !== null && source !== "login" },
    }))
  }
  if (token && source !== "login" && (previous === null || replaced)) {
    window.dispatchEvent(new CustomEvent("auth-session-started", {
      detail: { external: source === "external", replaced },
    }))
  }
}

export function getAuthSnapshot(): AuthSnapshot {
  applyToken(localStorage.getItem(STORAGE_KEY), "external")
  return { token: accessToken, generation }
}

export function getAuthGeneration(): number {
  return getAuthSnapshot().generation
}

export function getToken(): string | null {
  return getAuthSnapshot().token
}

export function canRecoverSession(): boolean {
  getAuthSnapshot()
  return allowCookieRecovery
}

export function registerRefreshHandler(handler: (snapshot: AuthSnapshot) => Promise<void>): void {
  onRefresh = handler
  scheduleRefresh()
}

export function setToken(token: string, source: "login" | "refresh"): number {
  localStorage.setItem(STORAGE_KEY, token)
  applyToken(token, source)
  return generation
}

export function clearToken(expected: AuthSnapshot): boolean {
  const current = getAuthSnapshot()
  if (expected.generation !== current.generation || expected.token !== current.token) return false
  if (!current.token && !allowCookieRecovery) return false
  localStorage.removeItem(STORAGE_KEY)
  applyToken(null, "clear")
  return true
}

window.addEventListener("storage", (event) => {
  if (event.storageArea === localStorage && (event.key === STORAGE_KEY || event.key === null)) {
    const current = getAuthSnapshot()
    if (event.newValue === null && current.token === null && allowCookieRecovery) {
      applyToken(null, "clear")
    }
  }
})
