import { IconMapPin } from "@tabler/icons-react"

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { CLOUD_LOCATIONS } from "@/constants/app"
import { CloudMap } from "@/modules/organizations/ui/overview/cloud-map"

export function OverviewLocations() {
  return (
    <Card className="gap-0 pb-0 shadow-lg">
      <CardHeader className="pb-4">
        <CardTitle>Where your cloud lives</CardTitle>
        <CardDescription>
          The regions your instances can run in.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap gap-2 pb-4">
        {CLOUD_LOCATIONS.map((location) => (
          <div
            className="bg-muted/60 flex items-center gap-2 rounded-full py-1 pr-3 pl-1.5 text-xs"
            key={location.id}
          >
            <span className="bg-primary/15 text-primary flex size-5 items-center justify-center rounded-full">
              <IconMapPin className="size-3" />
            </span>
            <span className="font-medium">{location.location}</span>
            <span className="text-muted-foreground font-mono">
              {location.region}
            </span>
          </div>
        ))}
      </CardContent>
      <div className="relative h-64 border-t md:h-72 xl:h-auto xl:min-h-72 xl:flex-1">
        <div className="absolute inset-0">
          <CloudMap />
        </div>
      </div>
    </Card>
  )
}
