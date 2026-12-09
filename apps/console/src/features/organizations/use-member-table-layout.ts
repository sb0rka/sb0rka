import { useCallback, useLayoutEffect, useState, type RefCallback } from "react"

export type MemberTablePreset = "members" | "projectMembers" | "access"
export type MemberTableTier = "list" | "compact" | "columns" | "full"

const listMax = 480

// Tuned for the longer RU labels (Администратор, Изменить роль, Отозвать доступ),
// and measured on the table's own width so the collapsible sidebar doesn't invert them.
const thresholds = {
  members: { metadata: 680, labels: 900, spacious: 1000 },
  projectMembers: { metadata: 780, labels: 960, spacious: 1080 },
  access: { metadata: 900, labels: 1080, spacious: 1200 },
} satisfies Record<MemberTablePreset, { metadata: number; labels: number; spacious: number }>

function tierFor(width: number, preset: MemberTablePreset) {
  const { metadata, labels, spacious } = thresholds[preset]
  if (width < listMax) return { tier: "list" as const, spacious: false }
  if (width < metadata) return { tier: "compact" as const, spacious: false }
  if (width < labels) return { tier: "columns" as const, spacious: false }
  return { tier: "full" as const, spacious: width >= spacious }
}

export function useMemberTableLayout(preset: MemberTablePreset) {
  const [node, setNode] = useState<HTMLElement | null>(null)
  const [layout, setLayout] = useState<{ tier: MemberTableTier; spacious: boolean }>({
    tier: "full",
    spacious: true,
  })

  const apply = useCallback((width: number) => {
    // Hidden tabs report 0; keep the last real tier so revealing them doesn't flash the list.
    if (width < 1) return
    const next = tierFor(width, preset)
    setLayout((current) =>
      current.tier === next.tier && current.spacious === next.spacious ? current : next,
    )
  }, [preset])

  const containerRef: RefCallback<HTMLElement> = useCallback((element) => {
    setNode(element)
    if (element) apply(element.getBoundingClientRect().width)
  }, [apply])

  useLayoutEffect(() => {
    if (!node) return
    apply(node.getBoundingClientRect().width)
    const observer = new ResizeObserver((entries) => {
      apply(entries[0]?.contentRect.width ?? node.getBoundingClientRect().width)
    })
    observer.observe(node)
    return () => observer.disconnect()
  }, [apply, node])

  return {
    containerRef,
    tier: layout.tier,
    isList: layout.tier === "list",
    showMetadataColumns: layout.tier === "columns" || layout.tier === "full",
    showActionLabels: layout.tier === "full",
    spacious: layout.spacious,
  }
}
