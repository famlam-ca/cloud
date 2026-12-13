"use client"

import { IconMapPin } from "@tabler/icons-react"

import { Hint } from "@/components/hint"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Item,
  ItemContent,
  ItemDescription,
  ItemTitle,
} from "@/components/ui/item"
import { CLOUD_LOCATIONS } from "@/constants/app"
import { api } from "@/lib/api/client"
import { CountryMap } from "@/modules/instances/ui/shared/country-map"

export function InstanceLocation({ instanceId }: { instanceId: string }) {
  const { data: instance } = api.instance.get.useQuery({ id: instanceId })

  const LOCATION_DETAILS = [
    { description: CLOUD_LOCATIONS.at(0)?.name, title: "Datacenter" },
    { description: instance?.pveNode, title: "Node" },
    {
      description: `🇨🇦 ${CLOUD_LOCATIONS.at(0)?.location.split(",")[1]}`,
      title: "Country",
    },
    { description: CLOUD_LOCATIONS.at(0)?.region, title: "Network zone" },
  ]

  return (
    <Card className="@container">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <IconMapPin className="size-5 text-primary" />
          Location
        </CardTitle>
      </CardHeader>
      <CardContent className="flex h-full flex-col justify-between gap-4 @md:flex-row @md:items-center @md:gap-0">
        <div className="grid flex-2 grid-cols-1 gap-4 @md:grid-cols-2">
          {LOCATION_DETAILS.map((detail) => (
            <Item className="px-0" key={detail.title}>
              <ItemContent>
                <ItemTitle className="text-sm font-normal text-muted-foreground">
                  {detail.title}
                </ItemTitle>
                {detail.description && (
                  <Hint content={detail.description} side="inline-start">
                    <ItemDescription className="line-clamp-1 font-medium text-foreground">
                      {detail.description}
                    </ItemDescription>
                  </Hint>
                )}
              </ItemContent>
            </Item>
          ))}
        </div>
        <div className="hidden h-full flex-1 items-center @md:inline-flex">
          <CountryMap />
        </div>
      </CardContent>
    </Card>
  )
}
