import { and, eq, isNull } from "drizzle-orm"
import type { Proxmox } from "proxmox-api"

import { env } from "@/env"
import {
  backupSchedulerId,
  getBackupQueue,
  removeBackupScheduler,
  upsertBackupScheduler,
} from "@/modules/instances/queues/backup-queue"
import { waitForProxmoxTask } from "@/modules/instances/services/instance"
import { getPlatformSetting } from "@/modules/platform-settings/services/platform-setting"
import { db } from "@/server/db"
import { instanceTable } from "@/server/db/schema"

const PROXMOX_DEFAULT_NODE = env.PROXMOX_NODE
const BACKUP_POLL_INTERVAL_MS = 5000
const BACKUP_TIMEOUT_MS = 2 * 60 * 60 * 1000

/**
 * Runs vzdump for one VM and waits for the task to finish. Retention is applied
 * by Proxmox for this VM's backups on the target storage (`prune-backups`).
 */
export async function backupInstance(
  proxmox: Proxmox.Api,
  vmid: number,
): Promise<void> {
  const storage = env.PROXMOX_BACKUP_STORAGE
  if (!storage) {
    throw new Error("PROXMOX_BACKUP_STORAGE is not configured")
  }

  const keepLast = await getPlatformSetting("backups.keepLast")

  const upid = await proxmox.nodes.$(PROXMOX_DEFAULT_NODE).vzdump.$post({
    compress: "zstd",
    mode: "snapshot",
    "notes-template": "{{guestname}} ({{vmid}})",
    "prune-backups": `keep-last=${keepLast}`,
    storage,
    vmid: String(vmid),
  })

  await waitForProxmoxTask(proxmox, upid, {
    pollIntervalMs: BACKUP_POLL_INTERVAL_MS,
    timeoutMs: BACKUP_TIMEOUT_MS,
  })
}

/**
 * Makes the BullMQ schedulers match the database, which is the source of
 * truth: every active instance with backups enabled gets a scheduler, any other
 * scheduler is removed. Safe to run on every boot, so losing Redis (or a
 * failed toggle) never silently ends or leaks backups.
 */
export async function reconcileBackupSchedulers(): Promise<{
  added: number
  removed: number
}> {
  const enabled = await db
    .select({ id: instanceTable.id })
    .from(instanceTable)
    .where(
      and(
        eq(instanceTable.backupEnabled, true),
        isNull(instanceTable.deletedAt),
      ),
    )

  const wanted = new Set(enabled.map((i) => backupSchedulerId(i.id)))
  const existing = await getBackupQueue().getJobSchedulers()
  const existingIds = new Set(existing.map((s) => s.id ?? s.key))

  let added = 0
  for (const i of enabled) {
    await upsertBackupScheduler({ instanceId: i.id })
    if (!existingIds.has(backupSchedulerId(i.id))) added++
  }

  let removed = 0
  for (const id of existingIds) {
    if (wanted.has(id)) continue
    if (!id.startsWith("backup:")) continue
    await removeBackupScheduler(id.slice("backup:".length))
    removed++
  }

  return { added, removed }
}
