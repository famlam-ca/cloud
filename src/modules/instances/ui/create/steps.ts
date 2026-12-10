import type * as z from "zod"

import type { refinedCreateInstanceSchema } from "@/modules/instances/schemas/instance"

export type CreateInstanceValues = z.infer<typeof refinedCreateInstanceSchema>

type FieldName = keyof CreateInstanceValues

export interface CreateInstanceStep {
  /** Short line under the title in the step nav. */
  description: string
  /** Fields this step owns; they must be filled and valid to move on. */
  fields: readonly FieldName[]
  id: string
  /** Lead text under the heading of the step card. */
  lead: string
  title: string
}

export const CREATE_INSTANCE_STEPS = [
  {
    description: "Name and access",
    fields: ["hostname", "sshKeyId"],
    id: "basics",
    lead: "Give the instance a name and choose the key you'll log in with.",
    title: "Basics",
  },
  {
    description: "Operating system",
    fields: ["operatingSystemId"],
    id: "image",
    lead: "The operating system the instance boots from.",
    title: "Image",
  },
  {
    description: "CPU, memory, disk",
    fields: ["resourcePlanId"],
    id: "plan",
    lead: "How much compute the instance gets.",
    title: "Plan",
  },
  {
    description: "Check and launch",
    fields: [],
    id: "review",
    lead: "Check everything before you launch.",
    title: "Review",
  },
] as const satisfies readonly CreateInstanceStep[]

export const LAST_STEP = CREATE_INSTANCE_STEPS.length - 1

/**
 * Whether every field a step owns has a value. The schema accepts empty
 * strings for the ids, so this is what actually gates "Continue".
 */
export function isStepFilled(
  index: number,
  values: Partial<CreateInstanceValues>,
) {
  const step: CreateInstanceStep = CREATE_INSTANCE_STEPS[index]
  return step.fields.every((name) => Boolean(values[name]))
}

/** Index of the first step that owns one of the given fields. */
export function stepOfField(name: string) {
  return CREATE_INSTANCE_STEPS.findIndex((step: CreateInstanceStep) =>
    step.fields.some((field) => field === name),
  )
}
