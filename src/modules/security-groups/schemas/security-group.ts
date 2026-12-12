import { createSelectSchema } from "drizzle-zod"
import * as z from "zod"

import {
  firewallRuleFieldsSchema,
  refineSourcePair,
} from "@/modules/instances/schemas/firewall-rule"
import {
  firewallSyncStatusEnum,
  securityGroupRuleTable,
  securityGroupTable,
} from "@/server/db/schema"

export const SECURITY_GROUP_NAME_MAX = 64
export const SECURITY_GROUP_DESCRIPTION_MAX = 500

export const securityGroupNameSchema = z
  .string()
  .trim()
  .min(1, "Enter a name")
  .max(
    SECURITY_GROUP_NAME_MAX,
    `Use at most ${SECURITY_GROUP_NAME_MAX} characters`,
  )

export const securityGroupDescriptionSchema = z
  .string()
  .trim()
  .max(
    SECURITY_GROUP_DESCRIPTION_MAX,
    `Use at most ${SECURITY_GROUP_DESCRIPTION_MAX} characters`,
  )

export const selectSecurityGroupSchema = createSelectSchema(securityGroupTable)

export type SecurityGroup = z.infer<typeof selectSecurityGroupSchema>

/** A group as lists and the detail page show it. */
export const securityGroupSummarySchema = selectSecurityGroupSchema
  .pick({
    createdAt: true,
    description: true,
    id: true,
    name: true,
    syncedAt: true,
    syncError: true,
    syncStatus: true,
    updatedAt: true,
  })
  .extend({
    /** Instances the group is attached to. */
    attachedCount: z.number(),
    ruleCount: z.number(),
  })

export type SecurityGroupSummary = z.infer<typeof securityGroupSummarySchema>

export const createSecurityGroupSchema = z.object({
  description: securityGroupDescriptionSchema.nullish(),
  name: securityGroupNameSchema,
})

export const updateSecurityGroupSchema = z.object({
  description: securityGroupDescriptionSchema.nullish(),
  id: z.string(),
  name: securityGroupNameSchema.optional(),
})

export const securityGroupSyncStatusSchema = z.enum(
  firewallSyncStatusEnum.enumValues,
)

export const selectSecurityGroupRuleSchema = createSelectSchema(
  securityGroupRuleTable,
  {
    createdAt: z.coerce.date().optional(),
    priority: z.int().min(0),
    updatedAt: z.coerce.date().optional(),
  },
)

export type SecurityGroupRule = z.infer<typeof selectSecurityGroupRuleSchema>

/** Same fields and validation as an instance firewall rule. */
export const createSecurityGroupRuleSchema = firewallRuleFieldsSchema
  .partial({
    comment: true,
    enabled: true,
    portRange: true,
    sourceCidr: true,
  })
  .extend({
    // without a priority the rule goes after the last one
    priority: z.int().min(0).optional(),
    securityGroupId: z.string(),
  })
  .superRefine(refineSourcePair)

export const updateSecurityGroupRuleSchema = firewallRuleFieldsSchema
  .partial()
  .extend({ id: z.uuid() })

/** An instance a group is attached to. */
export const attachedInstanceSchema = z.object({
  attachedAt: z.date(),
  hostname: z.string(),
  id: z.string(),
  status: z.string(),
})

/** A group attached to an instance, in evaluation order. */
export const instanceSecurityGroupSchema = z.object({
  attachedAt: z.date(),
  description: z.string().nullable(),
  name: z.string(),
  ruleCount: z.number(),
  securityGroupId: z.string(),
})
