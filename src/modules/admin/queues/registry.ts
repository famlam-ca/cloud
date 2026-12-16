import type { Queue } from "bullmq"

import {
  CLEANUP_ACTIVITY_QUEUE_KEY,
  getCleanupActivityQueue,
} from "@/modules/activity/queues/cleanup-activity-queue"
import {
  BACKUP_QUEUE_KEY,
  getBackupQueue,
} from "@/modules/instances/queues/backup-queue"
import {
  DELETE_INSTANCE_QUEUE_KEY,
  getDeleteInstanceQueue,
} from "@/modules/instances/queues/delete-instance-queue"
import {
  FIREWALL_SYNC_QUEUE_KEY,
  getFirewallSyncQueue,
} from "@/modules/instances/queues/firewall-sync-queue"
import {
  POWER_ACTION_QUEUE_KEY,
  getPowerActionQueue,
} from "@/modules/instances/queues/power-action-queue"
import {
  PROVISION_QUEUE_KEY,
  getProvisionQueue,
} from "@/modules/instances/queues/provision-queue"
import {
  SECURITY_GROUP_SYNC_QUEUE_KEY,
  getSecurityGroupSyncQueue,
} from "@/modules/security-groups/queues/security-group-sync-queue"

import {
  TEMPLATE_BUILD_QUEUE_KEY,
  getTemplateBuildQueue,
} from "./template-build-queue"

/** Every BullMQ queue the admin panel can inspect, keyed by a stable slug. */
export const QUEUES = {
  backup: {
    description: "Scheduled and on-demand vzdump backups",
    get: getBackupQueue,
    label: "Backups",
    name: BACKUP_QUEUE_KEY,
  },
  "cleanup-activity": {
    description: "Nightly activity log purge",
    get: getCleanupActivityQueue,
    label: "Activity cleanup",
    name: CLEANUP_ACTIVITY_QUEUE_KEY,
  },
  "delete-instance": {
    description: "Destroys instances once their grace period ends",
    get: getDeleteInstanceQueue,
    label: "Instance deletion",
    name: DELETE_INSTANCE_QUEUE_KEY,
  },
  "firewall-sync": {
    description: "Pushes firewall rules to Proxmox",
    get: getFirewallSyncQueue,
    label: "Firewall sync",
    name: FIREWALL_SYNC_QUEUE_KEY,
  },
  "power-action": {
    description: "Start, stop, shutdown and reboot",
    get: getPowerActionQueue,
    label: "Power actions",
    name: POWER_ACTION_QUEUE_KEY,
  },
  provision: {
    description: "Clones and configures new instances",
    get: getProvisionQueue,
    label: "Provisioning",
    name: PROVISION_QUEUE_KEY,
  },
  "security-group-sync": {
    description: "Pushes security group rules to Proxmox",
    get: getSecurityGroupSyncQueue,
    label: "Security group sync",
    name: SECURITY_GROUP_SYNC_QUEUE_KEY,
  },
  "template-build": {
    description: "Builds Proxmox templates from cloud images",
    get: getTemplateBuildQueue,
    label: "Template builds",
    name: TEMPLATE_BUILD_QUEUE_KEY,
  },
} satisfies Record<
  string,
  { description: string; get: () => Queue; label: string; name: string }
>

export type QueueSlug = keyof typeof QUEUES

export const QUEUE_SLUGS = Object.keys(QUEUES) as [QueueSlug, ...QueueSlug[]]

export const QUEUE_JOB_STATES = [
  "active",
  "waiting",
  "delayed",
  "failed",
  "completed",
] as const

export type QueueJobState = (typeof QUEUE_JOB_STATES)[number]
