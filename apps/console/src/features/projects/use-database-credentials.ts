import { useCallback, useEffect, useRef, useState } from "react"
import { copySecretFromGesture } from "@/lib/clipboard"
import { linkCredentialAbort, useCredentialScope } from "@/lib/use-credential-scope"
import { getDatabaseUri } from "./api"

export interface DatabaseConnectionFields {
  hostname: string
  port: string
  username: string
  password: string
  database: string
}

export function parsePostgresUri(uri: string): DatabaseConnectionFields | null {
  try {
    const normalized = uri.trim().replace(/^postgres(ql)?:/i, "http:")
    const u = new URL(normalized)
    const username = decodeURIComponent(u.username || "")
    const password = decodeURIComponent(u.password || "")
    const hostname = u.hostname
    const port = u.port || "5432"
    const pathDb = u.pathname.replace(/^\//, "")
    const database = decodeURIComponent(pathDb.split("/")[0] || "")
    if (!hostname) return null
    return { hostname, port, username, password, database }
  } catch {
    return null
  }
}

export function maskPostgresUri(parsed: {
  hostname: string
  port: string
  database: string
}): string {
  return `postgresql://****:****@${parsed.hostname}:${parsed.port}/${parsed.database}`
}

type CredentialField = "password" | "uri"

interface RevealedConnection {
  uri: string
  password: string
}

type PendingConnection = {
  controller: AbortController
  promise: Promise<RevealedConnection>
  readers: number
}

export function useDatabaseCredentials(
  projectId: string,
  resourceId: string | undefined,
  enabled: boolean,
) {
  const identity = enabled && projectId && resourceId ? JSON.stringify([projectId, resourceId]) : null
  const [fields, setFields] = useState<Omit<DatabaseConnectionFields, "password"> | null>(null)
  const [visible, setVisible] = useState<Partial<RevealedConnection>>({})
  const [isError, setIsError] = useState(false)
  const [isPending, setIsPending] = useState(false)
  const inFlight = useRef<PendingConnection | null>(null)
  const actions = useRef<Partial<Record<CredentialField, AbortController>>>({})
  const reset = useCallback(() => {
    inFlight.current = null
    actions.current = {}
    setFields(null)
    setVisible({})
    setIsError(false)
    setIsPending(false)
  }, [])
  const { getSignal } = useCredentialScope(identity, reset)

  const read = useCallback(async (actionSignal?: AbortSignal) => {
    if (!resourceId) throw new Error("Database id is required")
    const scope = getSignal()
    actionSignal?.throwIfAborted()
    let pending = inFlight.current
    if (!pending || pending.controller.signal.aborted) {
      const controller = new AbortController()
      const { signal } = controller
      const unlink = linkCredentialAbort(controller, scope)
      setIsPending(true)
      setIsError(false)
      const promise = (async () => {
        try {
          const uri = await getDatabaseUri(projectId, resourceId, signal)
          signal.throwIfAborted()
          getSignal()
          const parsed = parsePostgresUri(uri)
          if (!parsed) throw new Error("Invalid database URI")
          const { hostname, port, database, username, password } = parsed
          setFields({ hostname, port, database, username })
          return { uri, password }
        } catch (error) {
          signal.throwIfAborted()
          getSignal()
          setIsError(true)
          throw error
        } finally {
          unlink()
          if (inFlight.current?.controller === controller) {
            inFlight.current = null
            setIsPending(false)
          }
        }
      })()
      pending = { controller, promise, readers: 0 }
      inFlight.current = pending
    }

    const request = pending
    request.readers++
    let released = false
    function release() {
      if (released) return
      released = true
      request.readers--
      if (request.readers === 0 && inFlight.current === request) request.controller.abort()
    }
    actionSignal?.addEventListener("abort", release, { once: true })
    try {
      const resolved = await request.promise
      actionSignal?.throwIfAborted()
      scope.throwIfAborted()
      return resolved
    } finally {
      actionSignal?.removeEventListener("abort", release)
      release()
    }
  }, [getSignal, projectId, resourceId])

  useEffect(() => {
    if (identity) void read().catch(() => undefined)
  }, [identity, read])

  function hide(field: CredentialField) {
    actions.current[field]?.abort()
    delete actions.current[field]
    setVisible((current) => ({ ...current, [field]: undefined }))
  }

  async function runAction(field: CredentialField, action: (signal: AbortSignal) => Promise<void>) {
    const scope = getSignal()
    actions.current[field]?.abort()
    const controller = new AbortController()
    actions.current[field] = controller
    const unlink = linkCredentialAbort(controller, scope)
    try {
      await action(controller.signal)
      controller.signal.throwIfAborted()
    } catch (error) {
      controller.signal.throwIfAborted()
      throw error
    } finally {
      unlink()
      if (actions.current[field] === controller) delete actions.current[field]
    }
  }

  async function revealField(field: CredentialField, signal: AbortSignal) {
    signal.throwIfAborted()
    if (visible[field] !== undefined) return visible[field]
    if (field === "password" && visible.uri !== undefined) {
      const parsed = parsePostgresUri(visible.uri)
      if (parsed) return parsed.password
    }
    return (await read(signal))[field]
  }

  async function show(field: CredentialField) {
    await runAction(field, async (signal) => {
      const value = await revealField(field, signal)
      signal.throwIfAborted()
      setVisible((current) => ({ ...current, [field]: value }))
    })
  }

  async function copy(field: CredentialField) {
    await runAction(field, (scope) => copySecretFromGesture({
      visibleValue: visible[field],
      resolveValue: async (signal) => {
        const controller = new AbortController()
        const unlink = linkCredentialAbort(controller, scope, signal)
        try {
          return await revealField(field, controller.signal)
        } finally {
          unlink()
        }
      },
      isCurrent: () => !scope.aborted,
    }))
  }

  function retry() {
    // read() publishes failures while its scope remains active.
    void read().catch(() => undefined)
  }

  return { fields, password: visible.password, uri: visible.uri, isError, isPending, show, hide, copy, retry }
}
