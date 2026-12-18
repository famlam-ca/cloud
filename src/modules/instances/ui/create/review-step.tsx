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
import { cn } from "cn"
import type * as React from "react"

import { StatTile } from "@/components/stat-tile"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { formatMemory, releaseLabel } from "@/modules/catalog/helpers/display"
import { getFamilyIcon, getPlanIcon } from "@/modules/catalog/ui/catalog-icon"

import { PlanSpecs } from "./plan-step"
import type { CreateInstanceValues } from "./steps"
import { UnavailableValue } from "./unavailable-value"
import { useInstanceSelection } from "./use-selection"

function ReviewRow({
  detail,
  editLabel,
  icon: RowIcon,
  label,
  onEdit,
  value,
  wrap,
}: {
  detail?: React.ReactNode
  editLabel: string
  icon: Icon | React.ComponentType<{ className?: string }>
  label: string
  onEdit: () => void
  value: React.ReactNode
  /** Wrap long unbroken values (hostnames) onto two lines instead of one. */
  wrap?: boolean
}) {
  return (
    <div className="flex items-center gap-3 rounded-lg border bg-muted/30 p-3">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
        <RowIcon className="size-5" />
      </span>
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="text-xs text-muted-foreground">{label}</span>
        <span
          className={cn(
            "font-medium",
            wrap ? "line-clamp-2 wrap-anywhere" : "truncate",
          )}
        >
          {value}
        </span>
        {detail && (
          <span className="truncate text-xs text-muted-foreground">
            {detail}
          </span>
        )}
      </div>
      <Button
        aria-label={editLabel}
        className="shrink-0"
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

function NextStepsAlert() {
  return (
    <Alert variant="info">
      <IconInfoCircle />
      <AlertTitle>What happens next</AlertTitle>
      <AlertDescription>
        Provisioning starts right away and takes a few minutes. You&apos;ll land
        on the instance page, where you can follow its status and find the
        connection details.
      </AlertDescription>
    </Alert>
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
  const release = operatingSystem?.release

  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-1 gap-3 @2xl:grid-cols-2">
        <ReviewRow
          editLabel="Edit hostname"
          icon={IconServer2}
          label="Hostname"
          onEdit={() => onEdit(0)}
          value={<span className="font-mono">{values.hostname}</span>}
          wrap
        />
        <ReviewRow
          detail={
            sshKey && <span className="font-mono">{sshKey.fingerprint}</span>
          }
          editLabel="Edit SSH key"
          icon={IconKey}
          label="SSH key"
          onEdit={() => onEdit(0)}
          value={sshKey ? sshKey.name : <UnavailableValue />}
        />
        <ReviewRow
          detail={
            release && (
              <span className="capitalize">{releaseLabel(release)}</span>
            )
          }
          editLabel="Edit image"
          icon={getFamilyIcon(release?.family)}
          label="Image"
          onEdit={() => onEdit(1)}
          value={operatingSystem ? operatingSystem.name : <UnavailableValue />}
        />
        <ReviewRow
          detail={plan?.description}
          editLabel="Edit plan"
          icon={getPlanIcon(plan)}
          label="Plan"
          onEdit={() => onEdit(2)}
          value={plan ? plan.name : <UnavailableValue />}
        />
      </div>

      {/* Three tiles only fit their values once the card is wide enough;
          narrower cards use the compact strip from the plan cards. */}
      {plan && <PlanSpecs className="@2xl:hidden" plan={plan} />}
      {plan && (
        <div className="hidden gap-3 @2xl:grid @2xl:grid-cols-3">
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

      <NextStepsAlert />
    </div>
  )
}

/** Shaped like the review step: four choice rows, specs and the note. */
export function ReviewStepSkeleton() {
  return (
    <div aria-busy="true" className="flex flex-col gap-6">
      <div className="grid grid-cols-1 gap-3 @2xl:grid-cols-2">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton className="h-16.5 rounded-lg" key={i} />
        ))}
      </div>
      <Skeleton className="h-15 rounded-lg @2xl:hidden" />
      <div className="hidden gap-3 @2xl:grid @2xl:grid-cols-3">
        {Array.from({ length: 3 }, (_, i) => (
          <Skeleton className="h-24 rounded-xl" key={i} />
        ))}
      </div>
      <NextStepsAlert />
    </div>
  )
}
