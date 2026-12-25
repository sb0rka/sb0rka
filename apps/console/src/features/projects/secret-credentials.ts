import { useCallback, useRef, useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { getAuthGeneration } from "@/lib/auth-store"
import { copySecretFromGesture } from "@/lib/clipboard"
import { credentialAbort, linkCredentialAbort, useCredentialScope } from "@/lib/use-credential-scope"
import {
  createSecret,
  revealSecretValue,
  revealSecretVersion,
  updateSecretValue,
  type CreateSecretRequest,
  type RevealSecretValueResponse,
  type SecretListResponse,
  type SecretResponse,
  type UpdateSecretValueRequest,
} from "./api"
import { projectKeys } from "./queries"

function assertCurrentSession(generation: number) {
  if (generation !== getAuthGeneration()) {
    throw new DOMException("Aborted", "AbortError")
  }
}

async function syncCreatedSecret(
  client: ReturnType<typeof useQueryClient>,
  projectId: string,
  created: SecretResponse,
  generation: number,
) {
  const secretsKey = projectKeys.secrets(projectId)
  const detailKey = projectKeys.secretDetail(projectId, created.public_id)
  await Promise.all([
    client.cancelQueries({ queryKey: secretsKey, exact: true }),
    client.cancelQueries({ queryKey: detailKey, exact: true }),
  ])
  assertCurrentSession(generation)

  client.setQueryData(detailKey, created)
  client.setQueryData<SecretListResponse>(secretsKey, (current) => {
    if (current?.secrets.some((secret) => secret.public_id === created.public_id)) {
      return current
    }
    return {
      project_id: current?.project_id ?? created.project_id,
      secrets: [created, ...(current?.secrets ?? [])],
    }
  })

  void client.invalidateQueries({ queryKey: secretsKey, exact: true })
  void client.invalidateQueries({ queryKey: projectKeys.resources(projectId), exact: true })
}

async function syncRotatedSecret(
  client: ReturnType<typeof useQueryClient>,
  projectId: string,
  resourceId: string,
  generation: number,
) {
  assertCurrentSession(generation)
  void client.invalidateQueries({ queryKey: projectKeys.secrets(projectId), exact: true })
  void client.invalidateQueries({
    queryKey: projectKeys.secretDetail(projectId, resourceId),
    exact: true,
  })
  void client.invalidateQueries({ queryKey: projectKeys.resources(projectId), exact: true })
}

export function useCreateSecret(projectId: string) {
  const client = useQueryClient()
  const inFlight = useRef(false)
  const [isPending, setIsPending] = useState(false)

  const mutateAsync = useCallback(
    async (data: CreateSecretRequest) => {
      if (inFlight.current) throw new Error("Secret creation is already in progress")
      inFlight.current = true
      setIsPending(true)
      const generation = getAuthGeneration()
      try {
        const created = await createSecret(projectId, data)
        assertCurrentSession(generation)
        await syncCreatedSecret(client, projectId, created, generation)
        return created
      } finally {
        inFlight.current = false
        setIsPending(false)
      }
    },
    [client, projectId],
  )

  return { mutateAsync, isPending }
}

export function useUpdateSecretValue(projectId: string) {
  const client = useQueryClient()
  const inFlight = useRef(false)
  const [isPending, setIsPending] = useState(false)

  const mutateAsync = useCallback(
    async ({
      resourceId,
      ...data
    }: UpdateSecretValueRequest & { resourceId: string }) => {
      if (inFlight.current) throw new Error("Secret update is already in progress")
      inFlight.current = true
      setIsPending(true)
      const generation = getAuthGeneration()
      try {
        const updated = await updateSecretValue(projectId, resourceId, data)
        await syncRotatedSecret(client, projectId, resourceId, generation)
        return updated
      } finally {
        inFlight.current = false
        setIsPending(false)
      }
    },
    [client, projectId],
  )

  return { mutateAsync, isPending }
}

export class SecretVersionMismatchError extends Error {}

export function validateRevealedSecret(
  response: RevealSecretValueResponse,
  secretId: string,
  version: number,
  projectUuid?: string,
): string {
  if (response.secret_id !== secretId || response.version_no !== version ||
    (projectUuid !== undefined && response.project_id !== projectUuid)) {
    throw new SecretVersionMismatchError()
  }
  if (typeof response.value !== "string") throw new Error("Invalid secret response")
  return response.value
}

export function useSecretReveal({
  projectId, publicId, secretId, version, projectUuid, historical = false,
}: {
  projectId: string
  publicId: string
  secretId?: string
  version?: number
  projectUuid?: string
  historical?: boolean
}) {
  const client = useQueryClient()
  const [shown, setShown] = useState<{ signal: AbortSignal; value: string } | null>(null)
  const visible = useRef<typeof shown>(null)
  const pending = useRef<AbortController | null>(null)
  const copying = useRef<AbortController | null>(null)
  const [isPending, setIsPending] = useState(false)
  const reset = useCallback(() => {
    pending.current = null
    copying.current = null
    visible.current = null
    setShown(null)
    setIsPending(false)
  }, [])
  const identity = projectId && publicId && secretId && version !== undefined
    ? JSON.stringify([projectId, projectUuid, publicId, secretId, version, historical])
    : null
  const { getSignal, clear } = useCredentialScope(identity, reset)

  const resolve = useCallback(async (actionSignal?: AbortSignal) => {
    if (!secretId || version === undefined) throw credentialAbort()
    const scope = getSignal()
    actionSignal?.throwIfAborted()
    if (visible.current?.signal === scope) return visible.current.value

    const controller = new AbortController()
    const unlink = linkCredentialAbort(controller, scope, ...(actionSignal ? [actionSignal] : []))
    const { signal } = controller
    try {
      const response = historical
        ? await revealSecretVersion(projectId, publicId, version, signal)
        : await revealSecretValue(projectId, publicId, signal)
      signal.throwIfAborted()
      getSignal()
      return validateRevealedSecret(response, secretId, version, projectUuid)
    } catch (error) {
      signal.throwIfAborted()
      getSignal()
      if (!historical && error instanceof SecretVersionMismatchError) {
        void client.invalidateQueries({ queryKey: projectKeys.secretDetail(projectId, publicId), exact: true })
      }
      throw error
    } finally {
      unlink()
    }
  }, [client, getSignal, historical, projectId, projectUuid, publicId, secretId, version])

  const show = useCallback(async (actionSignal?: AbortSignal) => {
    const scope = getSignal()
    pending.current?.abort()
    const controller = new AbortController()
    pending.current = controller
    const unlink = linkCredentialAbort(controller, scope, ...(actionSignal ? [actionSignal] : []))
    setIsPending(true)
    try {
      const value = await resolve(controller.signal)
      controller.signal.throwIfAborted()
      const next = { signal: scope, value }
      visible.current = next
      setShown(next)
    } finally {
      unlink()
      if (pending.current === controller && !scope.aborted) {
        pending.current = null
        setIsPending(false)
      }
    }
  }, [getSignal, resolve])

  async function copy(format: (value: string) => string = (value) => value) {
    const scope = getSignal()
    copying.current?.abort()
    const controller = new AbortController()
    copying.current = controller
    const releaseScope = linkCredentialAbort(controller, scope)
    const value = visible.current?.signal === scope ? visible.current.value : null
    try {
      await copySecretFromGesture({
        visibleValue: value == null ? null : format(value),
        resolveValue: async (signal) => {
          const read = new AbortController()
          const unlink = linkCredentialAbort(read, controller.signal, signal)
          try {
            return format(await resolve(read.signal))
          } finally {
            unlink()
          }
        },
        isCurrent: () => !controller.signal.aborted,
      })
    } finally {
      releaseScope()
      if (copying.current === controller) copying.current = null
    }
  }

  return {
    value: shown && !shown.signal.aborted ? shown.value : null,
    isPending,
    getSignal,
    resolve,
    show,
    clear,
    copy,
  }
}
