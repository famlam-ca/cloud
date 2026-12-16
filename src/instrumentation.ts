export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    await import("./modules/instances/workers/provision-worker")
    await import("./modules/instances/workers/delete-instance-worker")
    await import("./modules/instances/workers/firewall-sync-worker")
    await import("./modules/instances/workers/power-action-worker")
    await import("./modules/activity/workers/cleanup-activity-worker")
    await import("./modules/instances/workers/backup-worker")
    await import("./modules/security-groups/workers/security-group-sync-worker")
    await import("./modules/admin/workers/template-build-worker")
  }
}
