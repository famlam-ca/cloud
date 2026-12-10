export type RoadmapStage =
  | "building"
  | "next"
  | "later"
  | "wishlist"
  | "shipped"

export type RoadmapItem = {
  note?: string
  stage: RoadmapStage
  title: string
}

export const roadmap: RoadmapItem[] = [
  {
    note: "Scheduled vzdump per instance through a queue/worker; restore comes later",
    stage: "building",
    title: "Snapshots/backups per instance",
  },
  {
    note: "Additional pages are planned",
    stage: "building",
    title: "Instance details",
  },
  {
    note: "Ties into the audit log read permission",
    stage: "building",
    title: "Audit/admin dashboard",
  },
  {
    note: "Bell in the header for system announcements, ahead of backups",
    stage: "shipped",
    title: "Notification system",
  },
  {
    note: "DB-backed permission matrix with editable roles and per-member overrides",
    stage: "shipped",
    title: "Per-org permissions / access control",
  },
  {
    stage: "shipped",
    title: "Activity log noise",
  },
  {
    stage: "shipped",
    title: "Firewall rule editing",
  },
  {
    stage: "shipped",
    title: "SSH key management",
  },
  {
    stage: "shipped",
    title: "`ciuser` standardized to `cloud-user`",
  },
  {
    note: "Flat 90-day purge, built as a queue/worker",
    stage: "shipped",
    title: "Activity log retention",
  },
  {
    stage: "next",
    title: "`qemu-guest-agent` missing from VM template",
  },
  {
    stage: "next",
    title: "Multi-network support (VLANs, multiple NICs, etc.)",
  },
  {
    stage: "next",
    title: "Resource quotas/limits per user or org",
  },
  {
    stage: "next",
    title: "Usage tracking",
  },
  {
    stage: "next",
    title: "Additional instance templates/images",
  },
  {
    stage: "next",
    title: "SSE upgrade (tRPC v11 + Redis pub/sub)",
  },
  {
    stage: "later",
    title: "Multi-node Proxmox support",
  },
  {
    stage: "later",
    title: "Polish/document `apiKey` plugin for API access",
  },
  {
    stage: "later",
    title: "Console access (noVNC)",
  },
  {
    note: "Requires physical locations across multiple regions",
    stage: "wishlist",
    title: "Compute location selection (multi-region)",
  },
  {
    stage: "wishlist",
    title: "VM migration between nodes (cold + live)",
  },
]
