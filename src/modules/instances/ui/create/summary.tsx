"use client"

import type { Icon } from "@tabler/icons-react"
import { IconKey, IconServer2 } from "@tabler/icons-react"
import { cn } from "cn"
import type * as React from "react"

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  getOperatingSystemFamilyIcon,
  getResourcePlanIcon,
} from "@/modules/catalog/helpers/display"

import { PlanSpecs } from "./plan-step"
import type { CreateInstanceValues } from "./steps"
import { useInstanceSelection } from "./use-selection"

function SummaryRow({
  icon: RowIcon,
  label,
  value,
}: {
  icon: Icon | React.ComponentType<{ className?: string }>
  label: string
  value: React.ReactNode
}) {
  return (
    <div className="flex items-center gap-3">
      <span
        className={cn(
          "flex size-8 shrink-0 items-center justify-center rounded-lg transition-colors",
          value
            ? "bg-primary/10 text-primary"
            : "bg-muted text-muted-foreground",
        )}
      >
        <RowIcon className="size-4" />
      </span>
      <div className="flex min-w-0 flex-col">
        <dt className="text-muted-foreground text-xs">{label}</dt>
        <dd
          className={cn(
            "truncate text-sm",
            value ? "font-medium" : "text-muted-foreground/70",
          )}
        >
          {value || "Not chosen yet"}
        </dd>
      </div>
    </div>
  )
}

/** Live recap of the choices so far, beside the steps on wide screens. */
export function CreateInstanceSummary({
  className,
  values,
}: {
  className?: string
  values: Partial<CreateInstanceValues>
}) {
  const { operatingSystem, plan, sshKey } = useInstanceSelection(values)

  return (
    <Card className={className} size="sm">
      <CardHeader>
        <CardTitle>Summary</CardTitle>
        <CardDescription>Updates as you make your choices.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        <dl className="flex flex-col gap-4">
          <SummaryRow
            icon={IconServer2}
            label="Hostname"
            value={
              values.hostname && (
                <span className="font-mono">{values.hostname}</span>
              )
            }
          />
          <SummaryRow icon={IconKey} label="SSH key" value={sshKey?.name} />
          <SummaryRow
            icon={getOperatingSystemFamilyIcon(
              operatingSystem?.release?.family,
            )}
            label="Image"
            value={operatingSystem?.name}
          />
          <SummaryRow
            icon={getResourcePlanIcon(plan?.slug)}
            label="Plan"
            value={plan?.name}
          />
        </dl>
        <PlanSpecs plan={plan} />
      </CardContent>
    </Card>
  )
}
