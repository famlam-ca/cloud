import { createInsertSchema, createSelectSchema } from "drizzle-zod"
import * as z from "zod"

import { validateSourcePair } from "@/modules/instances/helpers/firewall-source"
import type { firewallRuleSourceTypeEnum } from "@/server/db/schema"
import { instanceFirewallRuleTable } from "@/server/db/schema"

const instanceFirewallRuleSchemaConstraints = {
  createdAt: z.coerce.date().optional(),
  priority: z.int().min(0).max(1000),
  updatedAt: z.coerce.date().optional(),
}

export const insertInstanceFirewallRuleSchema = createInsertSchema(
  instanceFirewallRuleTable,
  instanceFirewallRuleSchemaConstraints,
)
export const selectInstanceFirewallRuleSchema = createSelectSchema(
  instanceFirewallRuleTable,
  instanceFirewallRuleSchemaConstraints,
)

export const firewallRuleFieldsSchema = selectInstanceFirewallRuleSchema.pick({
  action: true,
  comment: true,
  enabled: true,
  portRange: true,
  protocol: true,
  sourceCidr: true,
  sourceType: true,
})

export type FirewallRuleFields = z.infer<typeof firewallRuleFieldsSchema>

/** A change to a rule: only its own fields, never its instance or position. */
export const updateInstanceFirewallRuleSchema = firewallRuleFieldsSchema
  .partial()
  .extend({ id: z.uuid() })

/** A rule as the rule editor shows it: its fields plus its id and position. */
export type EditableFirewallRule = FirewallRuleFields & {
  id: string
  priority: number
}

/** Require `sourceCidr` when `sourceType` is "cidr". */
export function refineSourcePair(
  val: {
    sourceCidr?: string | null
    sourceType: FirewallRuleSourceTypeEnum
  },
  ctx: z.RefinementCtx,
) {
  const error = validateSourcePair(val.sourceType, val.sourceCidr)
  if (error) {
    ctx.addIssue({
      code: "custom",
      message: error,
      path: ["sourceCidr"],
    })
  }
}

export const createInstanceFirewallRuleSchema = insertInstanceFirewallRuleSchema
  .omit({
    createdAt: true,
    id: true,
    updatedAt: true,
  })
  // without a priority the rule goes after the last one
  .partial({ priority: true })
  .superRefine(refineSourcePair)

export type FirewallRuleSourceTypeEnum =
  (typeof firewallRuleSourceTypeEnum.enumValues)[number]
export type InstanceFirewallRule = z.infer<
  typeof selectInstanceFirewallRuleSchema
>
