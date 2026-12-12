import type * as React from "react"

import {
  Map,
  MapMarker,
  MarkerContent,
  MarkerPopup,
  MarkerTooltip,
} from "@/components/ui/map"
import { CLOUD_LOCATIONS } from "@/constants/app"

type CloudMapProps = React.ComponentProps<typeof Map>

export function CloudMap(props: CloudMapProps) {
  return (
    <Map center={[-122.8059, 49.294]} className="bg-card" zoom={12} {...props}>
      {CLOUD_LOCATIONS.map((location) => (
        <MapMarker
          key={location.id}
          latitude={location.lat}
          longitude={location.lng}
        >
          <MarkerContent />
          <MarkerTooltip>{location.name}</MarkerTooltip>
          <MarkerPopup>
            <div className="space-y-1">
              <p className="font-medium text-foreground">{location.name}</p>
              <div className="flex items-center gap-2">
                <p className="text-xs text-muted-foreground">
                  {location.location}
                </p>
                <p className="text-xs text-muted-foreground">
                  ({location.region})
                </p>
              </div>
            </div>
          </MarkerPopup>
        </MapMarker>
      ))}
    </Map>
  )
}
