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
    note: "Additional pages are planned",
    stage: "building",
    title: "Instance details",
  },
  {
    stage: "next",
    title: "Multi-network support (VLANs, multiple NICs, etc.)",
  },
  {
    note: "With usage tracking",
    stage: "next",
    title: "Resource quotas/limits per user or org",
  },
  {
    stage: "next",
    title: "Additional instance templates/images",
  },
  {
    stage: "later",
    title: "SSE upgrade (tRPC v11 + Redis pub/sub)",
  },
  {
    stage: "later",
    title: "Multi-node Proxmox support",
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
  {
    note: "Installed while a template is built, so every new instance has it",
    stage: "shipped",
    title: "`qemu-guest-agent` in VM templates",
  },
  {
    stage: "shipped",
    title: "Security groups",
  },
  {
    note: "The admin area will expand as the platform grows, but it is essentially ready.",
    stage: "shipped",
    title: "Audit/admin dashboard",
  },
  {
    note: "Scheduled vzdump per instance through a queue/worker; restore comes later",
    stage: "shipped",
    title: "Backups per instance",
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
]
