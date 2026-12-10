import type { InstanceBackupOverview } from "@/modules/instances/schemas/backup"

export function formatBackupSize(bytes: number) {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B"
  const units = ["B", "KB", "MB", "GB", "TB"]
  const exponent = Math.min(
    Math.floor(Math.log(bytes) / Math.log(1024)),
    units.length - 1,
  )
  const value = bytes / 1024 ** exponent
  return `${value.toFixed(value >= 100 || exponent === 0 ? 0 : 1)} ${units[exponent]}`
}

/**
 * What is happening with backups right now. The queue is the freshest source;
 * the database's `running` covers the moment between the worker picking a job
 * up and the queue reporting it.
 */
export function backupActivity(
  overview: Pick<InstanceBackupOverview, "lastStatus" | "pending">,
): "idle" | "queued" | "running" {
  if (overview.pending === "running") return "running"
  if (overview.pending === "queued") return "queued"
  if (overview.lastStatus === "running") return "running"
  return "idle"
}

/**
 * Why "Back up now" is unavailable, or `null` when it can be used. Shown as
 * the button's tooltip so the user knows what to change.
 */
export function backupNowBlocker(
  overview: Pick<
    InstanceBackupOverview,
    "configured" | "enabled" | "lastStatus" | "pending"
  >,
  instanceStatus: string,
): string | null {
  if (!overview.configured) return "Backups are not available on this platform"
  if (!overview.enabled) return "Turn on automatic backups first"
  if (backupActivity(overview) !== "idle") {
    return "A backup is already in progress"
  }
  if (instanceStatus !== "running" && instanceStatus !== "stopped") {
    return "Wait until the instance is running or stopped"
  }
  return null
}
