export function memberActionFocusTarget(trigger: HTMLButtonElement | undefined, ...filterIds: string[]) {
  if (trigger?.isConnected && !trigger.disabled && trigger.getClientRects().length > 0) return trigger
  for (const id of filterIds) {
    const filter = document.getElementById(id)
    if (filter instanceof HTMLButtonElement && !filter.disabled) return filter
  }
}

export function focusMemberFilterAfterRemoval(trigger: HTMLButtonElement, ...filterIds: string[]) {
  requestAnimationFrame(() => {
    if (document.activeElement === document.body || document.activeElement === trigger) {
      memberActionFocusTarget(undefined, ...filterIds)?.focus()
    }
  })
}
