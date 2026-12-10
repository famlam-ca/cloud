"use client"

import type { Icon } from "@tabler/icons-react"
import {
  IconCpu,
  IconDatabase,
  IconEdit,
  IconInfoCircle,
  IconKey,
  IconServer,
  IconServer2,
} from "@tabler/icons-react"
import type * as React from "react"

import { StatTile } from "@/components/stat-tile"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  formatMemory,
  getOperatingSystemFamilyIcon,
  getResourcePlanIcon,
} from "@/modules/catalog/helpers/display"

import type { CreateInstanceValues } from "./steps"
import { useInstanceSelection } from "./use-selection"

function ReviewRow({
  detail,
  editLabel,
  icon: RowIcon,
  label,
  onEdit,
  value,
}: {
  detail?: React.ReactNode
  editLabel: string
  icon: Icon | React.ComponentType<{ className?: string }>
  label: string
  onEdit: () => void
  value: React.ReactNode
}) {
  return (
    <div className="bg-muted/30 flex items-center gap-3 rounded-lg border p-3">
      <span className="bg-primary/10 text-primary flex size-10 shrink-0 items-center justify-center rounded-lg">
        <RowIcon className="size-5" />
      </span>
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="text-muted-foreground text-xs">{label}</span>
        <span className="truncate font-medium">{value ?? "—"}</span>
        {detail && (
          <span className="text-muted-foreground truncate text-xs">
            {detail}
          </span>
        )}
      </div>
      <Button
        aria-label={editLabel}
        onClick={onEdit}
        size="icon-sm"
        title={editLabel}
        type="button"
        variant="ghost"
      >
        <IconEdit />
      </Button>
    </div>
  )
}

export function ReviewStep({
  onEdit,
  values,
}: {
  onEdit: (stepIndex: number) => void
  values: Partial<CreateInstanceValues>
}) {
  const { operatingSystem, plan, sshKey } = useInstanceSelection(values)

  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-3 @2xl:grid-cols-2">
        <ReviewRow
          editLabel="Edit hostname"
          icon={IconServer2}
          label="Hostname"
          onEdit={() => onEdit(0)}
          value={<span className="font-mono">{values.hostname}</span>}
        />
        <ReviewRow
          detail={<span className="font-mono">{sshKey?.fingerprint}</span>}
          editLabel="Edit SSH key"
          icon={IconKey}
          label="SSH key"
          onEdit={() => onEdit(0)}
          value={sshKey?.name}
        />
        <ReviewRow
          detail={
            <span className="capitalize">
              {operatingSystem?.release?.codename}
            </span>
          }
          editLabel="Edit image"
          icon={getOperatingSystemFamilyIcon(operatingSystem?.release?.family)}
          label="Image"
          onEdit={() => onEdit(1)}
          value={operatingSystem?.name}
        />
        <ReviewRow
          detail={plan?.description}
          editLabel="Edit plan"
          icon={getResourcePlanIcon(plan?.slug)}
          label="Plan"
          onEdit={() => onEdit(2)}
          value={plan?.name}
        />
      </div>

      {plan && (
        <div className="grid grid-cols-1 gap-3 @md:grid-cols-3">
          <StatTile
            icon={IconCpu}
            label={plan.cores === 1 ? "vCPU" : "vCPUs"}
            value={plan.cores}
          />
          <StatTile
            icon={IconServer}
            label="Memory"
            value={formatMemory(plan.memory)}
          />
          <StatTile
            icon={IconDatabase}
            label="Disk"
            value={`${plan.disk} GB`}
          />
        </div>
      )}

      <Alert variant="info">
        <IconInfoCircle />
        <AlertTitle>What happens next</AlertTitle>
        <AlertDescription>
          Provisioning starts right away and takes a few minutes. You&apos;ll
          land on the instance page, where you can follow its status and find
          the connection details.
        </AlertDescription>
      </Alert>
    </div>
  )
}
