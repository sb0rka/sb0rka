import { QueryCache, QueryClient, type QueryKey } from "@tanstack/react-query"
import { isAccessLossError } from "./api-error"
import { defaultQueryPolicy, retryQuery } from "./query-policy"

const accessLost = new WeakSet<object>()

export const queryClient = new QueryClient({
  queryCache: new QueryCache({
    onError: (error, query) => {
      if (isAccessLossError(error)) accessLost.add(query)
    },
    // A transient failure or a manual cache write cannot restore access.
    onSuccess: (_data, query) => accessLost.delete(query),
  }),
  defaultOptions: {
    queries: {
      ...defaultQueryPolicy,
      retry: retryQuery,
    },
    mutations: {
      retry: 0,
    },
  },
})

export function hasQueryLostAccess(client: QueryClient, queryKey: QueryKey): boolean {
  const query = client.getQueryCache().find({ queryKey, exact: true })
  return query !== undefined && (accessLost.has(query) || isAccessLossError(query.state.error))
}
