import { isCancelledError } from "@tanstack/react-query"
import { ApiError } from "./api-client"

export const defaultQueryPolicy = {
  staleTime: 5 * 60 * 1000,
  refetchOnWindowFocus: false,
}

export const membershipQueryPolicy = {
  staleTime: 0,
  refetchOnWindowFocus: true,
}

export function retryQuery(failureCount: number, error: unknown): boolean {
  if (failureCount >= 1 || isCancelledError(error)) return false
  if (error instanceof Error && error.name === "AbortError") return false
  return !(error instanceof ApiError) || error.status >= 500
}
