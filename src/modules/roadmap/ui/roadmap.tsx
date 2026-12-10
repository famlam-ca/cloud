import { roadmap } from "@/modules/roadmap/data/roadmap"
import { groupRoadmap } from "@/modules/roadmap/helpers/group"
import { RoadmapHorizons } from "@/modules/roadmap/ui/horizons"
import { RoadmapNow } from "@/modules/roadmap/ui/now"
import { RoadmapSectionNav } from "@/modules/roadmap/ui/section-nav"
import { RoadmapShipped } from "@/modules/roadmap/ui/shipped"
import { RoadmapSummary } from "@/modules/roadmap/ui/summary"

export function Roadmap() {
  const { counts, horizons, inProgress, shipped } = groupRoadmap(roadmap)

  return (
    <div className="space-y-12 lg:space-y-16">
      <div className="grid items-end gap-8 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <div>
          <p className="text-primary mb-3 text-xs font-semibold tracking-widest uppercase">
            Roadmap
          </p>
          <h1 className="text-4xl tracking-tight text-balance sm:text-5xl">
            What&apos;s being built
          </h1>
          <p className="text-muted-foreground mt-4 max-w-xl text-base text-pretty">
            Things that have shipped, what&apos;s in the works, and where the
            platform is headed next.
          </p>
        </div>
        <RoadmapSummary counts={counts} />
      </div>

      <div className="grid gap-12 lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-16">
        <aside className="hidden lg:block">
          <RoadmapSectionNav
            horizons={horizons}
            inProgress={inProgress}
            shipped={shipped}
          />
        </aside>
        <div className="min-w-0 space-y-14">
          <RoadmapNow items={inProgress} />
          <RoadmapHorizons horizons={horizons} />
          <RoadmapShipped items={shipped} />
        </div>
      </div>
    </div>
  )
}
