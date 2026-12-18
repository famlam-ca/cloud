"use client"

import { IconStack2 } from "@tabler/icons-react"
import { cn } from "cn"
import { type Control, Controller } from "react-hook-form"

import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldLabel,
  FieldTitle,
} from "@/components/ui/field"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Skeleton } from "@/components/ui/skeleton"
import { api } from "@/lib/api/client"
import { formatMemory } from "@/modules/catalog/helpers/display"
import type { ResourcePlan } from "@/modules/catalog/schemas/resource-plan"
import { getPlanIcon } from "@/modules/catalog/ui/catalog-icon"

import type { CreateInstanceValues } from "./steps"

export function PlanSpecs({
  className,
  plan,
}: {
  className?: string
  plan: ResourcePlan | undefined
}) {
  const specs = [
    { label: plan?.cores === 1 ? "vCPU" : "vCPUs", value: plan?.cores },
    { label: "Memory", value: plan && formatMemory(plan.memory) },
    { label: "Disk", value: plan && `${plan.disk} GB` },
  ]

  return (
    <dl
      className={cn(
        "grid grid-cols-3 divide-x rounded-lg bg-muted/50",
        "group-has-data-checked/field-label:divide-primary/20 group-has-data-checked/field-label:bg-primary/10",
        className,
      )}
    >
      {specs.map((spec) => (
        <div className="flex flex-col gap-0.5 px-3 py-2" key={spec.label}>
          <dt className="text-xs text-muted-foreground">{spec.label}</dt>
          <dd className="font-heading font-semibold tabular-nums">
            {spec.value ?? "—"}
          </dd>
        </div>
      ))}
    </dl>
  )
}

export function PlanStep({
  control,
}: {
  control: Control<CreateInstanceValues>
}) {
  const [resourcePlans] = api.resourcePlan.list.useSuspenseQuery()

  const plans = resourcePlans
    .filter((plan) => plan.status === "active")
    .toSorted(
      (a, b) => a.cores - b.cores || a.memory - b.memory || a.disk - b.disk,
    )

  if (plans.length === 0) {
    return (
      <Empty className="border border-dashed bg-muted/40 py-12">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <IconStack2 />
          </EmptyMedia>
          <EmptyTitle>No plans available</EmptyTitle>
          <EmptyDescription>
            There are no resource plans to choose from right now. Ask an admin
            to enable one in the catalog.
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    )
  }

  return (
    <Controller
      control={control}
      name="resourcePlanId"
      render={({ field, fieldState }) => (
        <>
          <RadioGroup
            aria-label="Resource plan"
            className="grid grid-cols-1 gap-3 @2xl:grid-cols-2 @5xl:grid-cols-3"
            name={field.name}
            onValueChange={field.onChange}
            value={field.value}
          >
            {plans.map((plan) => {
              const Icon = getPlanIcon(plan)
              const id = `plan-${plan.slug}`

              return (
                <FieldLabel htmlFor={id} key={plan.id}>
                  <Field className="gap-4">
                    <div className="flex items-start gap-3">
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                        <Icon className="size-4.5" />
                      </span>
                      <FieldContent className="min-w-0">
                        <FieldTitle className="wrap-anywhere">
                          {plan.name}
                        </FieldTitle>
                        <FieldDescription>{plan.description}</FieldDescription>
                      </FieldContent>
                      <RadioGroupItem
                        aria-invalid={fieldState.invalid}
                        id={id}
                        value={plan.id}
                      />
                    </div>
                    <PlanSpecs plan={plan} />
                  </Field>
                </FieldLabel>
              )
            })}
          </RadioGroup>
          {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
        </>
      )}
    />
  )
}

/** Shaped like the plan step's grid of plan cards. */
export function PlanStepSkeleton() {
  return (
    <div
      aria-busy="true"
      className="grid grid-cols-1 gap-3 @2xl:grid-cols-2 @5xl:grid-cols-3"
    >
      {Array.from({ length: 3 }, (_, i) => (
        <Skeleton className="h-38 rounded-lg" key={i} />
      ))}
    </div>
  )
}
