import * as z from "zod"

import { backupStatusEnum } from "@/server/db/schema"

export const instanceBackupSchema = z.object({
  createdAt: z.date(),
  notes: z.string().nullable(),
  protected: z.boolean(),
  size: z.number(),
  volid: z.string(),
})

export type InstanceBackup = z.infer<typeof instanceBackupSchema>

export const instanceBackupOverviewSchema = z.object({
  /** Whether the platform currently lets organizations turn backups on. */
  canEnable: z.boolean(),
  /** Whether a backup storage is configured on the platform at all. */
  configured: z.boolean(),
  enabled: z.boolean(),
  keepLast: z.number(),
  lastError: z.string().nullable(),
  lastRunAt: z.date().nullable(),
  lastStatus: z.enum(backupStatusEnum.enumValues).nullable(),
  nextRunAt: z.date().nullable(),
  /** A backup of this instance waiting for, or being run by, the worker. */
  pending: z.enum(["queued", "running"]).nullable(),
})

export type InstanceBackupOverview = z.infer<
  typeof instanceBackupOverviewSchema
>
