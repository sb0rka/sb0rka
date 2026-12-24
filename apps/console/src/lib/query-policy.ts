import { isCancelledError } from "@tanstack/react-query"
import { ApiError } from "./api-error"

export const defaultQueryPolicy = {
  staleTime: 5 * 60 * 1000,
  refetchOnWindowFocus: false,
} as const

export const liveQueryPolicy = {
  staleTime: 0,
  refetchOnWindowFocus: true,
} as const

export const membershipQueryPolicy = liveQueryPolicy

export const staticQueryPolicy = {
  staleTime: Infinity,
  refetchOnWindowFocus: false,
} as const

export const ephemeralQueryPolicy = {
  staleTime: 0,
  gcTime: 0,
  retry: false,
} as const

export function retryQuery(failureCount: number, error: unknown): boolean {
  if (failureCount >= 1 || isCancelledError(error)) return false
  if (error instanceof ApiError) return error.status >= 500
  return error instanceof TypeError && error.name !== "AbortError"
}
