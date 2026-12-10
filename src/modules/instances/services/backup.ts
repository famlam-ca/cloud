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

export interface InstanceBackupArchive {
  createdAt: Date
  notes: string | null
  protected: boolean
  size: number
  volid: string
}

/**
 * The backup archives of one VM on the backup storage, newest first. Archives
 * older than `since` are dropped: Proxmox only knows the vmid, and a vmid can
 * be reused after an instance is deleted, so an older archive belongs to a
 * previous owner of that vmid.
 */
export async function listInstanceBackups(
  proxmox: Proxmox.Api,
  vmid: number,
  since: Date,
): Promise<InstanceBackupArchive[]> {
  const storage = env.PROXMOX_BACKUP_STORAGE
  if (!storage) return []

  const content = await proxmox.nodes
    .$(PROXMOX_DEFAULT_NODE)
    .storage.$(storage)
    .content.$get({ content: "backup", vmid })

  const sinceSeconds = Math.floor(since.getTime() / 1000)

  return content
    .filter((item) => item.vmid === vmid)
    .filter((item) => (item.ctime ?? 0) >= sinceSeconds)
    .map((item) => ({
      createdAt: new Date((item.ctime ?? 0) * 1000),
      notes: item.notes?.trim() || null,
      protected: !!item.protected,
      size: item.size,
      volid: item.volid,
    }))
    .toSorted((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
}

/** Deletes one archive from the backup storage and waits for it to be gone. */
export async function deleteBackupArchive(
  proxmox: Proxmox.Api,
  volid: string,
): Promise<void> {
  const storage = env.PROXMOX_BACKUP_STORAGE
  if (!storage) {
    throw new Error("PROXMOX_BACKUP_STORAGE is not configured")
  }

  const upid = await proxmox.nodes
    .$(PROXMOX_DEFAULT_NODE)
    .storage.$(storage)
    .content.$(volid)
    .$delete()

  // Most storage types delete synchronously and return nothing; some return a
  // task to wait for.
  if (typeof upid === "string" && upid.startsWith("UPID:")) {
    await waitForProxmoxTask(proxmox, upid, { timeoutMs: 5 * 60 * 1000 })
  }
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
