"use client"

import type { Icon } from "@tabler/icons-react"
import { IconKey, IconServer2 } from "@tabler/icons-react"
import { cn } from "cn"
import type * as React from "react"

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { getFamilyIcon, getPlanIcon } from "@/modules/catalog/ui/catalog-icon"

import { PlanSpecs } from "./plan-step"
import type { CreateInstanceValues } from "./steps"
import { UnavailableValue } from "./unavailable-value"
import {
  type InstanceSelection,
  unavailableFields,
  useInstanceSelection,
} from "./use-selection"

function SummaryRow({
  icon: RowIcon,
  label,
  loading,
  value,
  wrap,
}: {
  icon: Icon | React.ComponentType<{ className?: string }>
  label: string
  loading?: boolean
  value: React.ReactNode
  /** Wrap long unbroken values (hostnames) onto two lines instead of one. */
  wrap?: boolean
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
      <div className="flex min-w-0 flex-1 flex-col">
        <dt className="text-xs text-muted-foreground">{label}</dt>
        {loading ? (
          <dd className="py-0.5">
            <Skeleton className="h-4 w-28" />
          </dd>
        ) : (
          <dd
            className={cn(
              "text-sm",
              wrap ? "line-clamp-2 wrap-anywhere" : "truncate",
              value ? "font-medium" : "text-muted-foreground/70",
            )}
          >
            {value || "Not chosen yet"}
          </dd>
        )}
      </div>
    </div>
  )
}

/**
 * The summary card for given choices. `loading` keeps the hostname but shows
 * placeholders for the choices that need the catalog.
 */
export function CreateInstanceSummaryCard({
  className,
  loading,
  selection,
  values,
}: {
  className?: string
  loading?: boolean
  selection: Partial<InstanceSelection>
  values: Partial<CreateInstanceValues>
}) {
  const { operatingSystem, plan, sshKey } = selection
  const unavailable = new Set(
    unavailableFields(values, selection).map(({ key }) => key),
  )

  return (
    <Card className={className} size="sm">
      <CardHeader>
        <CardTitle>Summary</CardTitle>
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
            wrap
          />
          <SummaryRow
            icon={IconKey}
            label="SSH key"
            loading={loading}
            value={
              unavailable.has("sshKey") ? <UnavailableValue /> : sshKey?.name
            }
          />
          <SummaryRow
            icon={getFamilyIcon(operatingSystem?.release?.family)}
            label="Image"
            loading={loading}
            value={
              unavailable.has("operatingSystem") ? (
                <UnavailableValue />
              ) : (
                operatingSystem?.name
              )
            }
          />
          <SummaryRow
            icon={getPlanIcon(plan)}
            label="Plan"
            loading={loading}
            value={unavailable.has("plan") ? <UnavailableValue /> : plan?.name}
          />
        </dl>
        <PlanSpecs plan={plan} />
      </CardContent>
    </Card>
  )
}

export function CreateInstanceSummary({
  className,
  values,
}: {
  className?: string
  values: Partial<CreateInstanceValues>
}) {
  const selection = useInstanceSelection(values)

  return (
    <CreateInstanceSummaryCard
      className={className}
      selection={selection}
      values={values}
    />
  )
}
