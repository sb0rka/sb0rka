import { BarChart3, Cpu, Database, DoorClosedLocked, KeyRound, LayoutGrid, Settings } from "lucide-react"
import { databasesEnabled } from "@/features/system/info"

export const PROJECT_TABS = [
  "overview",
  "models",
  "databases",
  "data-explorer",
  "secrets",
  "members",
  "settings",
] as const

export type ProjectTab = (typeof PROJECT_TABS)[number]

export function isProjectTab(value: string | null): value is ProjectTab {
  return value !== null && (PROJECT_TABS as readonly string[]).includes(value)
}

export function isProjectTabLocked(tab: ProjectTab): boolean {
  return !databasesEnabled && (tab === "databases" || tab === "data-explorer")
}

export function resolveProjectTab(value: string | null): ProjectTab {
  if (!isProjectTab(value) || isProjectTabLocked(value)) return "overview"
  return value
}

export const projectTabIcon = {
  overview: BarChart3,
  models: Cpu,
  databases: Database,
  "data-explorer": LayoutGrid,
  secrets: KeyRound,
  members: DoorClosedLocked,
  settings: Settings,
} as const satisfies Record<ProjectTab, typeof BarChart3>
