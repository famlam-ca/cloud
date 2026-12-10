import { createInsertSchema, createSelectSchema } from "drizzle-zod"
import * as z from "zod"

import { env } from "@/env"
import { selectInstanceSSHKeySchema } from "@/modules/instances/schemas/instance-ssh-key"
import { selectIpAllocationSchema } from "@/modules/networking/schemas/ip-allocation"
import type { instanceStatusEnum } from "@/server/db/schema"
import { instanceTable, operatingSystemFamilyEnum } from "@/server/db/schema"

const instanceSchemaConstraints = {
  cores: z.int().min(1).max(64),
  createdAt: z.coerce.date().optional(),
  disk: z.int().min(1).max(1024),
  memory: z
    .int()
    .min(512)
    .max(1024 * 64),
  pveVmid: z
    .int()
    .min(env.NEXT_PUBLIC_PROXMOX_CLOUD_VM_VMID_RANGE[0])
    .max(env.NEXT_PUBLIC_PROXMOX_CLOUD_VM_VMID_RANGE[1]),
  updatedAt: z.coerce.date().optional(),
}

const insertInstanceSchema = createInsertSchema(
  instanceTable,
  instanceSchemaConstraints,
)
export const selectInstanceSchema = createSelectSchema(
  instanceTable,
  instanceSchemaConstraints,
).extend({
  ipAllocations: z.array(selectIpAllocationSchema),
  sshKeys: z.array(selectInstanceSSHKeySchema),
})

export const instanceListItemSchema = selectInstanceSchema.extend({
  operatingSystem: z
    .object({
      name: z.string(),
      release: z.object({
        family: z.enum(operatingSystemFamilyEnum.enumValues),
        version: z.string(),
      }),
    })
    .nullable(),
  /** The caller's effective permissions on this instance. */
  permissions: z.array(z.string()),
})

const createInstanceSchema = insertInstanceSchema
  .omit({
    cores: true,
    createdAt: true,
    deletedAt: true,
    disk: true,
    id: true,
    memory: true,
    networkId: true,
    operatingSystemId: true,
    organizationId: true,
    pveNode: true,
    pveVmid: true,
    resourcePlanId: true,
    status: true,
    updatedAt: true,
  })
  .extend({
    // inject a custom operatingSystemId to allow both uuid and slug
    operatingSystemId: z.union([z.uuid(), z.string()]),
    // inject a custom resourcePlanId to allow both uuid and slug
    resourcePlanId: z.union([z.uuid(), z.string()]),
    sshKeyId: z.string(),
  })

const hostnameRegex =
  /^(?=.{3,63}$)[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(\.[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/

export const basicInfoSchema = createInstanceSchema
  .pick({
    hostname: true,
    sshKeyId: true,
  })
  .refine((data) => hostnameRegex.test(data.hostname), {
    message:
      "Hostname must be 3-63 characters, alphanumeric, and may include hyphens or dots.",
    path: ["hostname"],
  })

export const operatingSystemSchema = createInstanceSchema.pick({
  operatingSystemId: true,
})

export const resourcePlanSchema = createInstanceSchema.pick({
  resourcePlanId: true,
})

export const refinedCreateInstanceSchema = createInstanceSchema.refine(
  (data) => hostnameRegex.test(data.hostname),
  {
    message:
      "Hostname must be 3-63 characters, alphanumeric, and may include hyphens or dots.",
    path: ["hostname"],
  },
)
export const refinedUpdateInstanceSchema = insertInstanceSchema
  .pick({
    hostname: true,
  })
  .partial()
  .extend({ id: z.uuid() })
  .refine((data) => !data.hostname || hostnameRegex.test(data.hostname), {
    message:
      "Hostname must be 3-63 characters, alphanumeric, and may include hyphens or dots.",
    path: ["hostname"],
  })

export type Instance = z.infer<typeof selectInstanceSchema>
export type InstanceListItem = z.infer<typeof instanceListItemSchema>
export type InstanceStatusEnum = (typeof instanceStatusEnum.enumValues)[number]

export const instancePowerActionEnum = z.enum([
  "start",
  "reboot",
  "shutdown",
  "stop",
])

export type InstancePowerActionEnum = z.infer<typeof instancePowerActionEnum>
