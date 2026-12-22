import { ApiError } from "./api-error"
import { createAuthCoordinator, requireSession, withAuthLock, withAuthTimeout } from "./auth-coordinator"
import { clearToken, getAuthSnapshot, setToken } from "./auth-store"

export { ApiError } from "./api-error"

const USE_MOCK_API = import.meta.env.VITE_USE_MOCK_API === "true"
const AUTH_BASE_URL = USE_MOCK_API
  ? ""
  : (import.meta.env.VITE_AUTH_BASE_URL ?? "https://auth.sb0rka.ru")
const RESOURCE_BASE_URL = USE_MOCK_API
  ? ""
  : (import.meta.env.VITE_API_BASE_URL ?? "https://api.sb0rka.ru")
const QUERY_RUNNER_BASE_URL =
  import.meta.env.VITE_QUERY_RUNNER_BASE_URL ?? "https://psql-executor.proxy.sb0rka.ru"

const COOKIE_PATHS = ["/auth/login", "/auth/refresh", "/auth/logout", "/identity/users/current/password"]

const FORM_PATHS = [
  "/auth/login",
  "/identity/users",
  "/identity/users/current",
  "/identity/users/current/password",
]
const AUTH_REQUEST_TIMEOUT_MS = 30_000

interface RequestOptions {
  method?: string
  path: string
  body?: Record<string, string>
  json?: unknown
  auth?: boolean
  base?: "auth" | "resource" | "queryRunner"
  signal?: AbortSignal
  clearOnUnauthorized?: boolean
}

const auth = createAuthCoordinator(AUTH_BASE_URL)

export const refresh = auth.refresh

function baseUrlFor(base: RequestOptions["base"]): string {
  if (base === "resource") return RESOURCE_BASE_URL
  if (base === "queryRunner") return QUERY_RUNNER_BASE_URL
  return AUTH_BASE_URL
}

function buildFetchInit(opts: RequestOptions, token: string | null): RequestInit {
  const init: RequestInit = { method: opts.method ?? "GET", signal: opts.signal }
  const headers: Record<string, string> = {}

  if (COOKIE_PATHS.some((p) => opts.path.startsWith(p))) {
    init.credentials = "include"
  }

  if (opts.auth !== false && token) {
    headers["Authorization"] = `Bearer ${token}`
  }

  if (opts.json !== undefined) {
    headers["Content-Type"] = "application/json"
    init.body = JSON.stringify(opts.json)
  } else if (opts.body && FORM_PATHS.some((p) => opts.path.startsWith(p))) {
    headers["Content-Type"] = "application/x-www-form-urlencoded"
    init.body = new URLSearchParams(opts.body).toString()
  }

  init.headers = headers
  return init
}

export async function apiRequest<T = unknown>(
  opts: RequestOptions,
  generation = getAuthSnapshot().generation,
): Promise<T> {
  const res = await performRequest(opts, generation)
  requireSession(generation, opts.signal)
  if (res.status === 204) return undefined as T
  const data = await res.json()
  requireSession(generation, opts.signal)
  return data as T
}

export async function apiRequestText(opts: RequestOptions): Promise<string> {
  const { generation } = getAuthSnapshot()
  const res = await performRequest(opts, generation)
  const data = await res.text()
  requireSession(generation, opts.signal)
  return data
}

async function performRequest(
  opts: RequestOptions,
  generation: number,
  sessionOperation?: "logout" | "end",
): Promise<Response> {
  const url = `${baseUrlFor(opts.base)}${opts.path}`
  let sent = requireSession(generation, opts.signal)
  let res = await fetch(url, buildFetchInit(opts, sent.token))

  requireSession(generation, opts.signal)
  if (res.status === 401 && opts.auth !== false && opts.path !== "/auth/refresh") {
    try {
      if (sessionOperation) {
        await auth.refreshWhileLocked(sent, opts.signal, sessionOperation === "logout")
      } else {
        await auth.refresh(sent, "unauthorized")
      }
    } catch (error) {
      opts.signal?.throwIfAborted()
      throw error
    }
    sent = requireSession(generation, opts.signal)
    res = await fetch(url, buildFetchInit(opts, sent.token))
    requireSession(generation, opts.signal)
  }

  if (!res.ok) {
    const message = await res.text()
    requireSession(generation, opts.signal)
    if (res.status === 401 && opts.clearOnUnauthorized && !sessionOperation) {
      const cleared = await withAuthLock(async () => {
        opts.signal?.throwIfAborted()
        if (!clearToken(sent)) return false
        auth.forgetOperation(sent.token)
        return true
      }, opts.signal)
      if (!cleared) {
        requireSession(generation, opts.signal)
        throw new ApiError(503, "Session refreshed while checking credentials")
      }
    }
    throw new ApiError(res.status, message)
  }
  return res
}

export async function requestLogin(json: Record<string, string>): Promise<number> {
  return withAuthLock(async () => {
    const previousToken = getAuthSnapshot().token
    const token = await withAuthTimeout(AUTH_REQUEST_TIMEOUT_MS, async (signal) => {
      const path = "/auth/login"
      const response = await fetch(`${AUTH_BASE_URL}${path}`, buildFetchInit({
        method: "POST", path, auth: false, json, signal,
      }, null))
      if (!response.ok) throw new ApiError(response.status, await response.text())
      const data: { access_token?: unknown } | null = await response.json()
      if (typeof data?.access_token !== "string" || !data.access_token) {
        throw new SyntaxError("Login response did not include an access token")
      }
      return data.access_token
    })
    // The login response established a new session independently of the previous one.
    const generation = setToken(token, "login")
    auth.forgetOperation(previousToken)
    return generation
  })
}

export async function requestSessionEnd(opts: RequestOptions, logout = false): Promise<void> {
  const started = getAuthSnapshot()
  const finishLogout = logout ? auth.beginLogout(started) : undefined
  try {
    await withAuthLock(async () => {
      requireSession(started.generation, opts.signal)
      let succeeded = false
      try {
        await withAuthTimeout(AUTH_REQUEST_TIMEOUT_MS, async (signal) => {
          await performRequest({ ...opts, signal }, started.generation, logout ? "logout" : "end")
        }, opts.signal)
        succeeded = true
      } finally {
        const current = getAuthSnapshot()
        if ((succeeded || logout) && current.generation === started.generation && clearToken(current)) {
          auth.forgetOperation(current.token)
        }
      }
    }, opts.signal)
  } finally {
    finishLogout?.()
  }
}

export function getAuthBaseUrl(): string {
  return AUTH_BASE_URL || window.location.origin
}
