"use client"

import { IconCpu, IconDatabase, IconServer } from "@tabler/icons-react"

import { StatTile } from "@/components/stat-tile"
import { Skeleton } from "@/components/ui/skeleton"
import { api } from "@/lib/api/client"

export function InstanceResources({ instanceId }: { instanceId: string }) {
  const { data: instance } = api.instance.get.useQuery({ id: instanceId })

  if (!instance) {
    return (
      <div aria-busy="true" className="grid grid-cols-3 gap-3">
        {Array.from({ length: 3 }, (_, i) => (
          <Skeleton className="h-32 rounded-xl" key={i} />
        ))}
      </div>
    )
  }

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
      <StatTile icon={IconCpu} label="vCPUs" value={instance.cores} />
      <StatTile
        icon={IconServer}
        label="Memory"
        value={`${(instance.memory / 1024).toFixed(1)} GB`}
      />
      <StatTile
        icon={IconDatabase}
        label="Disk"
        value={`${instance.disk} GB`}
      />
    </div>
  )
}
