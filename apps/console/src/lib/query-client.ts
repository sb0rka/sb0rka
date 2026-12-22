import { QueryClient } from "@tanstack/react-query"
import { defaultQueryPolicy, retryQuery } from "./query-policy"

export const queryClient = new QueryClient({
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
