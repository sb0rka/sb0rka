import { afterEach, expect, it, vi } from "vitest"
import { apiRequest } from "./api-client"
import { clearToken, getAuthSnapshot, setToken } from "./auth-store"

function sessionToken(jti: string, exp: number) {
  const payload = btoa(JSON.stringify({ sid: "test-session", jti, exp }))
  return `header.${payload}.signature`
}

afterEach(() => {
  vi.unstubAllGlobals()
  clearToken(getAuthSnapshot())
})

it("shares one refresh across concurrent 401s and retries each request with the new token", async () => {
  const now = Math.floor(Date.now() / 1000)
  const expired = sessionToken("expired", now - 60)
  const fresh = sessionToken("fresh", now + 3600)
  setToken(expired, "login")

  const paths = ["/projects/1/dbis", "/projects/1/secrets", "/projects/1/resources"]
  const refresh = vi.fn(() => Response.json({ access_token: fresh }))
  const attempts = new Map<string, (string | null)[]>()
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    if (url.endsWith("/auth/refresh")) return refresh()

    const path = paths.find((candidate) => url.endsWith(candidate))
    if (!path) throw new Error(`Unexpected request to ${url}`)
    const authorization = new Headers(init?.headers).get("Authorization")
    attempts.set(path, [...(attempts.get(path) ?? []), authorization])
    if (authorization !== `Bearer ${fresh}`) return new Response(null, { status: 401 })
    return Response.json({ path })
  })

  const results = await Promise.all(paths.map((path) => apiRequest({ base: "resource", path })))

  expect(refresh).toHaveBeenCalledTimes(1)
  for (const path of paths) {
    expect(attempts.get(path)).toEqual([`Bearer ${expired}`, `Bearer ${fresh}`])
  }
  expect(results).toEqual(paths.map((path) => ({ path })))
})
