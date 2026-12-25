import { getAuthGeneration } from "@/lib/auth-store"

export class ClipboardNeedsRevealError extends Error {
  constructor() {
    super("Reveal the value before copying")
    this.name = "ClipboardNeedsRevealError"
  }
}

export class ClipboardWriteError extends Error {}

export function credentialCopyErrorKey(error: unknown, fallback = "common.messages.copyFailed") {
  if (error instanceof ClipboardNeedsRevealError) return "common.messages.copyNeedsReveal"
  if (error instanceof ClipboardWriteError) return "common.messages.copyFailed"
  return fallback
}

export function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError"
}

export async function copyPlainText(value: string): Promise<void> {
  await navigator.clipboard.writeText(value)
}

export async function copySecretFromGesture({
  visibleValue, resolveValue, isCurrent,
}: {
  visibleValue?: string | null
  resolveValue: (signal: AbortSignal) => Promise<string>
  isCurrent: () => boolean
}): Promise<void> {
  const generation = getAuthGeneration()
  function assertCurrent() {
    if (generation !== getAuthGeneration() || !isCurrent()) {
      throw new DOMException("Aborted", "AbortError")
    }
  }

  assertCurrent()
  if (visibleValue != null) {
    try {
      await copyPlainText(visibleValue)
    } catch {
      assertCurrent()
      throw new ClipboardWriteError()
    }
    assertCurrent()
    return
  }

  if (typeof navigator.clipboard?.write !== "function" || typeof ClipboardItem === "undefined") {
    throw new ClipboardNeedsRevealError()
  }

  const controller = new AbortController()
  let revealFailure: { error: unknown } | undefined
  // Safari needs write() in the click gesture. The browser can request the blob after the reveal.
  const blob = Promise.resolve()
    .then(() => {
      controller.signal.throwIfAborted()
      assertCurrent()
      return resolveValue(controller.signal)
    })
    .then((value) => {
      controller.signal.throwIfAborted()
      assertCurrent()
      return new Blob([value], { type: "text/plain" })
    })
    .catch((error: unknown) => {
      revealFailure = { error }
      throw error
    })

  // A permission error can arrive before the browser attaches to the blob promise.
  void blob.catch(() => undefined)
  try {
    await navigator.clipboard.write([new ClipboardItem({ "text/plain": blob })])
    assertCurrent()
  } catch {
    assertCurrent()
    if (revealFailure) throw revealFailure.error
    throw new ClipboardNeedsRevealError()
  } finally {
    controller.abort()
  }
}
