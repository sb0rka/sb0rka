import { useSyncExternalStore } from "react"

const MD_UP_QUERY = "(min-width: 768px)"

function subscribe(onStoreChange: () => void) {
  const mediaQuery = window.matchMedia(MD_UP_QUERY)
  mediaQuery.addEventListener("change", onStoreChange)
  return () => mediaQuery.removeEventListener("change", onStoreChange)
}

export function useMdUp() {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(MD_UP_QUERY).matches,
    () => false,
  )
}
