import { useCallback, useEffect, useRef, useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { isAbortError } from "@/lib/clipboard"
import { linkCredentialAbort, useCredentialScope } from "@/lib/use-credential-scope"
import { listAvailableOpenAiModels, revealSecretValue, type OpenAiModelInfo, type SecretListResponse } from "./api"
import { useSecrets } from "./hooks"
import { projectKeys } from "./queries"
import { SecretVersionMismatchError, validateRevealedSecret } from "./secret-credentials"

interface Credentials {
  identity: string
  openaiUrl: string
  openaiKey: string
  signal: AbortSignal
}

const noModels: OpenAiModelInfo[] = []

function getAiSecretSelection(projectId: string, metadata: SecretListResponse | undefined) {
  const urls = metadata?.secrets.filter((secret) => secret.name.trim().toLowerCase() === "llm_base_url") ?? []
  const keys = metadata?.secrets.filter((secret) => secret.name.trim().toLowerCase() === "llm_api_key") ?? []
  if (urls.length > 1 || keys.length > 1) return { status: "ambiguous", identity: null } as const
  const [url] = urls
  const [key] = keys
  if (!url || !key) return { status: "missing", identity: null } as const
  const projectUuid = metadata?.project_id
  const identity = projectId && projectUuid && url.public_id && url.secret_id &&
    key.public_id && key.secret_id &&
    url.current_version_no !== undefined && key.current_version_no !== undefined
    ? JSON.stringify([projectId, projectUuid, url.public_id, url.secret_id, url.current_version_no,
      key.public_id, key.secret_id, key.current_version_no])
    : null
  return { status: "ready", url, key, identity } as const
}

export function useDataExplorerAiConfig(projectId: string) {
  const client = useQueryClient()
  const secrets = useSecrets(projectId)
  const metadata = secrets.credentialData
  const projectUuid = metadata?.project_id
  const selection = getAiSecretSelection(projectId, metadata)
  const { identity } = selection
  const url = selection.status === "ready" ? selection.url : undefined
  const key = selection.status === "ready" ? selection.key : undefined
  const urlPublicId = url?.public_id
  const urlId = url?.secret_id
  const urlVersion = url?.current_version_no
  const keyPublicId = key?.public_id
  const keyId = key?.secret_id
  const keyVersion = key?.current_version_no

  const [credentials, setCredentials] = useState<Credentials | null>(null)
  const [models, setModels] = useState<OpenAiModelInfo[]>([])
  const [status, setStatus] = useState<"idle" | "loading" | "refreshing">("idle")
  const [error, setError] = useState<"config" | "models" | null>(null)
  const inFlight = useRef<Promise<void> | null>(null)
  const reset = useCallback(() => {
    inFlight.current = null
    setCredentials(null)
    setModels([])
    setStatus("idle")
    setError(null)
  }, [])
  const { getSignal } = useCredentialScope(identity, reset)

  const load = useCallback((refresh: boolean) => {
    if (!identity || !urlPublicId || !urlId || urlVersion === undefined ||
      !keyPublicId || !keyId || keyVersion === undefined) return
    if (inFlight.current) return inFlight.current
    let signal: AbortSignal
    try {
      signal = getSignal()
    } catch {
      return
    }

    setStatus(refresh ? "refreshing" : "loading")
    setError(null)
    const attempt = (async () => {
      let discoveredCredentials: Credentials
      const reveal = new AbortController()
      const unlink = linkCredentialAbort(reveal, signal)
      try {
        const [urlReveal, keyReveal] = await Promise.all([
          revealSecretValue(projectId, urlPublicId, reveal.signal),
          revealSecretValue(projectId, keyPublicId, reveal.signal),
        ])
        signal.throwIfAborted()
        getSignal()
        const openaiUrl = validateRevealedSecret(urlReveal, urlId, urlVersion, projectUuid).trim()
        const openaiKey = validateRevealedSecret(keyReveal, keyId, keyVersion, projectUuid).trim()
        if (!openaiUrl || !openaiKey) throw new Error("Empty AI credentials")
        discoveredCredentials = { identity, openaiUrl, openaiKey, signal }
        setCredentials(discoveredCredentials)
      } catch (error) {
        if (signal.aborted || isAbortError(error)) return
        setCredentials(null)
        setModels([])
        setError("config")
        if (error instanceof SecretVersionMismatchError) {
          void client.invalidateQueries({ queryKey: projectKeys.secrets(projectId), exact: true })
        }
        return
      } finally {
        // If either reveal fails, the remaining response can no longer form a credential pair.
        reveal.abort()
        unlink()
      }

      try {
        const result = await listAvailableOpenAiModels(discoveredCredentials)
        signal.throwIfAborted()
        getSignal()
        setModels(result)
      } catch (error) {
        if (signal.aborted || isAbortError(error)) return
        setModels([])
        setError("models")
      }
    })().finally(() => {
      if (!signal.aborted && inFlight.current === attempt) {
        inFlight.current = null
        setStatus("idle")
      }
    })
    inFlight.current = attempt
    return attempt
  }, [client, getSignal, identity, keyId, keyPublicId, keyVersion, projectId, projectUuid, urlId, urlPublicId, urlVersion])

  useEffect(() => {
    void load(false)
  }, [load])

  async function refresh() {
    if (inFlight.current) return inFlight.current
    let signal: AbortSignal | undefined
    if (identity) {
      try {
        signal = getSignal()
      } catch {
        return
      }
    }
    const result = await secrets.refetch({ cancelRefetch: false })
    // A changed selection is loaded by its own effect after metadata updates.
    if (!signal || signal.aborted || !result.isSuccess ||
      getAiSecretSelection(projectId, result.data).identity !== identity) return
    return load(true)
  }

  const metadataUnavailable = secrets.hasLostAccess || (!metadata && secrets.isError)
  const configError = selection.status === "ambiguous"
    ? "dataExplorer.aiConfigAmbiguous"
    : metadataUnavailable || (selection.status === "ready" && !identity) || error === "config"
      ? "dataExplorer.mobileAiConfigError"
      : null
  const credentialsAvailable = credentials?.identity === identity && !credentials.signal.aborted

  return {
    credentials: credentialsAvailable ? credentials : null,
    models: credentialsAvailable ? models : noModels,
    isLoading: secrets.isPending || status === "loading",
    isRefreshing: secrets.isFetching || status === "refreshing",
    isMissingConfig: Boolean(metadata) && selection.status === "missing",
    showConfig: selection.status !== "missing" || metadataUnavailable,
    configError,
    isModelsError: credentialsAvailable && error === "models",
    refresh,
  }
}
