"use client"

import * as React from "react"
import { toast } from "sonner"

import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { api } from "@/lib/api/client"
import { slugify } from "@/lib/slugify"

import { FormDialog, toInt, useChanged } from "../shared/form-dialog"

export type PlanValues = {
  cores: number
  description: string
  disk: number
  memory: number
  name: string
  slug: string
  status: "active" | "inactive" | "deprecated"
}

const EMPTY: PlanValues = {
  cores: 1,
  description: "",
  disk: 20,
  memory: 1024,
  name: "",
  slug: "",
  status: "active",
}

const STATUS_OPTIONS = ["active", "inactive", "deprecated"] as const

export function PlanFormDialog({
  onOpenChange,
  open,
  plan,
}: {
  onOpenChange: (open: boolean) => void
  open: boolean
  /** Omit to create. */
  plan?: PlanValues & { id: string }
}) {
  const id = React.useId()
  const utils = api.useUtils()
  const initial = React.useCallback(
    (): PlanValues =>
      plan
        ? {
            cores: plan.cores,
            description: plan.description,
            disk: plan.disk,
            memory: plan.memory,
            name: plan.name,
            slug: plan.slug,
            status: plan.status,
          }
        : EMPTY,
    [plan],
  )
  const [values, setValues] = React.useState<PlanValues>(initial)
  const [slugTouched, setSlugTouched] = React.useState(!!plan)

  // Start from the selected plan (or a blank form) each time it opens.
  if (useChanged(open) && open) {
    setValues(initial())
    setSlugTouched(!!plan)
  }

  const onSuccess = async () => {
    toast.success(plan ? "Plan updated" : "Plan created")
    onOpenChange(false)
    await Promise.all([
      utils.admin.plan.invalidate(),
      utils.resourcePlan.invalidate(),
      utils.admin.overview.invalidate(),
    ])
  }
  const onError = (error: { message: string }) => toast.error(error.message)

  const create = api.admin.plan.create.useMutation({ onError, onSuccess })
  const update = api.admin.plan.update.useMutation({ onError, onSuccess })
  const pending = create.isPending || update.isPending

  const set = <K extends keyof PlanValues>(key: K, value: PlanValues[K]) =>
    setValues((prev) => ({ ...prev, [key]: value }))

  const valid =
    values.name.trim() !== "" &&
    /^[a-z0-9]+(-[a-z0-9]+)*$/.test(values.slug) &&
    values.description.trim() !== "" &&
    values.cores >= 1 &&
    values.cores <= 64 &&
    values.memory >= 512 &&
    values.memory <= 65536 &&
    values.disk >= 1 &&
    values.disk <= 1024

  return (
    <FormDialog
      canSubmit={valid}
      description={
        plan
          ? "Changing the size only affects instances created from now on."
          : "A size members can pick when they create an instance."
      }
      onOpenChange={onOpenChange}
      onSubmit={() =>
        plan ? update.mutate({ id: plan.id, ...values }) : create.mutate(values)
      }
      open={open}
      pending={pending}
      submitLabel={plan ? "Save plan" : "Create plan"}
      title={plan ? `Edit ${plan.name}` : "New resource plan"}
    >
      <div className="grid grid-cols-2 gap-4">
        <Field>
          <FieldLabel htmlFor={`${id}-name`}>Name</FieldLabel>
          <Input
            id={`${id}-name`}
            onChange={(e) => {
              set("name", e.target.value)
              if (!slugTouched) set("slug", slugify(e.target.value))
            }}
            placeholder="Medium"
            value={values.name}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor={`${id}-slug`}>Slug</FieldLabel>
          <Input
            className="font-mono"
            id={`${id}-slug`}
            onChange={(e) => {
              setSlugTouched(true)
              set("slug", e.target.value)
            }}
            placeholder="medium"
            value={values.slug}
          />
        </Field>
      </div>
      <Field>
        <FieldLabel htmlFor={`${id}-description`}>Description</FieldLabel>
        <Textarea
          id={`${id}-description`}
          onChange={(e) => set("description", e.target.value)}
          placeholder="For small web apps and dev boxes"
          rows={2}
          value={values.description}
        />
      </Field>
      <div className="grid grid-cols-3 gap-4">
        <Field>
          <FieldLabel htmlFor={`${id}-cores`}>vCPU</FieldLabel>
          <Input
            id={`${id}-cores`}
            max={64}
            min={1}
            onChange={(e) => set("cores", toInt(e.target.value))}
            type="number"
            value={values.cores}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor={`${id}-memory`}>Memory (MB)</FieldLabel>
          <Input
            id={`${id}-memory`}
            max={65536}
            min={512}
            onChange={(e) => set("memory", toInt(e.target.value))}
            step={512}
            type="number"
            value={values.memory}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor={`${id}-disk`}>Disk (GB)</FieldLabel>
          <Input
            id={`${id}-disk`}
            max={1024}
            min={1}
            onChange={(e) => set("disk", toInt(e.target.value))}
            type="number"
            value={values.disk}
          />
        </Field>
      </div>
      <Field>
        <FieldLabel htmlFor={`${id}-status`}>Status</FieldLabel>
        <Select
          onValueChange={(value) => value && set("status", value)}
          value={values.status}
        >
          <SelectTrigger className="capitalize" id={`${id}-status`}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {STATUS_OPTIONS.map((status) => (
              <SelectItem className="capitalize" key={status} value={status}>
                {status}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <FieldDescription>
          Only active plans can be picked for new instances.
        </FieldDescription>
      </Field>
    </FormDialog>
  )
}
