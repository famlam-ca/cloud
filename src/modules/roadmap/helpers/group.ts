import type { RoadmapItem, RoadmapStage } from "@/modules/roadmap/data/roadmap"

type PlannedStage = Exclude<RoadmapStage, "building" | "shipped">

/** Planned stages in timeline order, nearest first. */
export const PLANNED_STAGES = [
  { id: "next", title: "Stuff coming up" },
  { id: "later", title: "Someday, maybe" },
  { id: "wishlist", title: "Long-term wishlist" },
] as const satisfies { id: PlannedStage; title: string }[]

export type RoadmapHorizon = {
  id: PlannedStage
  items: RoadmapItem[]
  title: string
}

export type RoadmapView = {
  counts: { building: number; planned: number; shipped: number; total: number }
  horizons: RoadmapHorizon[]
  inProgress: RoadmapItem[]
  shipped: RoadmapItem[]
}

/**
 * Splits the flat roadmap into page sections by stage, keeping list order
 * within each stage. Planned stages without items are dropped.
 */
export function groupRoadmap(items: RoadmapItem[]): RoadmapView {
  const byStage = (stage: RoadmapStage) =>
    items.filter((item) => item.stage === stage)

  const inProgress = byStage("building")
  const shipped = byStage("shipped")
  const horizons = PLANNED_STAGES.map((stage) => ({
    id: stage.id,
    items: byStage(stage.id),
    title: stage.title,
  })).filter((horizon) => horizon.items.length > 0)

  return {
    counts: {
      building: inProgress.length,
      planned: items.length - inProgress.length - shipped.length,
      shipped: shipped.length,
      total: items.length,
    },
    horizons,
    inProgress,
    shipped,
  }
}
