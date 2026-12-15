import { useQuery } from "@tanstack/react-query"
import { useAuth } from "@/features/auth/auth-provider"
import { ApiError, apiRequest } from "@/lib/api-client"

interface TelemetryRange {
  from: string
  to: string
}

interface ResourceActivityReport extends TelemetryRange {
  groups: {
    kind: string
    days: { date: string; count: number }[]
  }[]
}

interface LlmUsageCounts {
  request_count: number
  input_tokens: number
  cached_tokens: number
  output_tokens: number
  total_tokens: number
}

interface LlmUsageReport extends TelemetryRange {
  models: {
    model_id: string
    slug: string
    name: string
    total: LlmUsageCounts
    days: (LlmUsageCounts & { date: string })[]
  }[]
}

function getTelemetryReport<T extends TelemetryRange>(
  projectId: string,
  report: "resources" | "llm",
  range: TelemetryRange,
  resourceId?: string,
): Promise<T> {
  const params = new URLSearchParams({ from: range.from, to: range.to })
  if (resourceId) params.set("resource_id", resourceId)
  return apiRequest<T>({
    path: `/projects/${encodeURIComponent(projectId)}/telemetry/${report}?${params}`,
    base: "resource",
  })
}

function retryTelemetry(failureCount: number, error: Error) {
  return failureCount < 1 && (!(error instanceof ApiError) || error.status >= 500)
}

export function useResourceActivity(projectId: string, range: TelemetryRange) {
  const { isAuthenticated } = useAuth()
  return useQuery({
    queryKey: ["projects", projectId, "telemetry", "resources", range.from, range.to],
    queryFn: () => getTelemetryReport<ResourceActivityReport>(projectId, "resources", range),
    enabled: isAuthenticated && !!projectId,
    refetchOnMount: "always",
    refetchOnWindowFocus: "always",
    retry: retryTelemetry,
  })
}

export function useDailyLlmUsage(projectId: string, date: string, resourceId?: string) {
  const { isAuthenticated } = useAuth()
  return useQuery({
    queryKey: ["projects", projectId, "telemetry", "llm", date, date, resourceId ?? null],
    queryFn: () => getTelemetryReport<LlmUsageReport>(projectId, "llm", { from: date, to: date }, resourceId),
    enabled: isAuthenticated && !!projectId && !!date,
    refetchOnMount: "always",
    refetchOnWindowFocus: "always",
    retry: retryTelemetry,
  })
}
