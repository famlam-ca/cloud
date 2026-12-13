import * as z from "zod"

import { instanceStatusEnum } from "@/server/db/schema"

export const sshKeyTypes = ["rsa", "ed25519"] as const

const sshKeyConstraints = {
  comment: z.string().max(255).nullish(),
  name: z.string().min(3).max(255),
}

const insertSSHKeySchema = z.object({
  ...sshKeyConstraints,
  fingerprint: z.string(),
  id: z.string(),
  organizationId: z.string(),
  publicKey: z.string(),
  type: z.enum(sshKeyTypes).default("ed25519"),
  userId: z.string(),
})

export const selectSSHKeySchema = z.object({
  ...sshKeyConstraints,
  comment: z.string().nullable(),
  createdAt: z.date(),
  fingerprint: z.string(),
  id: z.string(),
  organizationId: z.string(),
  publicKey: z.string(),
  type: z.enum(sshKeyTypes),
  updatedAt: z.date(),
  userId: z.string(),
})

/** An instance a key was put on at creation, as the list shows it. */
export const sshKeyInstanceSchema = z.object({
  hostname: z.string(),
  id: z.string(),
  status: z.enum(instanceStatusEnum.enumValues),
})

/**
 * A key in the organization's list, with the live instances it is on. Only
 * instances the caller may read are included.
 */
export const sshKeyListItemSchema = selectSSHKeySchema.extend({
  instances: z.array(sshKeyInstanceSchema),
})

export const generateSSHKeySchema = insertSSHKeySchema.pick({
  comment: true,
  name: true,
  type: true,
})
export const importSSHKeySchema = insertSSHKeySchema.pick({
  comment: true,
  name: true,
  publicKey: true,
})

export type SSHKey = z.infer<typeof selectSSHKeySchema>
export type SSHKeyInstance = z.infer<typeof sshKeyInstanceSchema>
export type SSHKeyListItem = z.infer<typeof sshKeyListItemSchema>
export type SSHKeyTypeEnum = (typeof sshKeyTypes)[number]
