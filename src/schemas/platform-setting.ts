import * as z from "zod"

/**
 * Every platform-wide setting the admin panel can change. The database only
 * stores overrides: a key without a row uses `default` here (or the server's
 * env fallback, see `getPlatformSetting`).
 *
 * Client-safe on purpose, so the settings form renders straight from it.
 */

type SettingInput =
  | { kind: "switch" }
  | { kind: "number"; max: number; min: number; unit: string }

type PlatformSettingConfig<T extends z.ZodType> = {
  default: z.infer<T>
  description: string
  group: PlatformSettingGroup
  input: SettingInput
  label: string
  schema: T
}

export const PLATFORM_SETTING_GROUPS = {
  activity: {
    description: "How long the platform keeps its activity log.",
    label: "Activity log",
  },
  backups: {
    description: "Scheduled vzdump backups for instances.",
    label: "Backups",
  },
  instances: {
    description: "Creating and deleting instances across all organizations.",
    label: "Instances",
  },
} as const

export type PlatformSettingGroup = keyof typeof PLATFORM_SETTING_GROUPS

function setting<T extends z.ZodType>(
  config: PlatformSettingConfig<T>,
): PlatformSettingConfig<T> {
  return config
}

export const platformSettingRegistry = {
  "activity.retentionDays": setting({
    default: 90,
    description:
      "Activity older than this is purged by the nightly cleanup job. A DEV_ACTIVITY_RETENTION_DAYS env value still wins in development.",
    group: "activity",
    input: { kind: "number", max: 365, min: 7, unit: "days" },
    label: "Activity retention",
    schema: z.int().min(7).max(365),
  }),
  "backups.keepLast": setting({
    default: 3,
    description:
      "How many backups Proxmox keeps per instance (prune-backups keep-last). Applies from the next backup run.",
    group: "backups",
    input: { kind: "number", max: 30, min: 1, unit: "backups" },
    label: "Backups kept per instance",
    schema: z.int().min(1).max(30),
  }),
  "backups.memberToggleEnabled": setting({
    default: true,
    description:
      "Let organizations turn on backups for their instances. Turning this off does not stop backups that are already enabled.",
    group: "backups",
    input: { kind: "switch" },
    label: "Allow enabling backups",
    schema: z.boolean(),
  }),
  "instances.creationEnabled": setting({
    default: true,
    description:
      "When off, nobody can create new instances. Existing instances keep running.",
    group: "instances",
    input: { kind: "switch" },
    label: "Allow new instances",
    schema: z.boolean(),
  }),
  "instances.deletionGraceDays": setting({
    default: 7,
    description:
      "How long a deleted instance waits before it is destroyed in Proxmox. Only used in production; development deletes right away.",
    group: "instances",
    input: { kind: "number", max: 30, min: 0, unit: "days" },
    label: "Deletion grace period",
    schema: z.int().min(0).max(30),
  }),
  "instances.maxPerOrganization": setting({
    default: 0,
    description:
      "The most live instances one organization can have. 0 means no limit.",
    group: "instances",
    input: { kind: "number", max: 1000, min: 0, unit: "instances" },
    label: "Instances per organization",
    schema: z.int().min(0).max(1000),
  }),
} satisfies Record<string, PlatformSettingConfig<z.ZodType>>

export type PlatformSettingKey = keyof typeof platformSettingRegistry

export type PlatformSettingValue<K extends PlatformSettingKey> = z.infer<
  (typeof platformSettingRegistry)[K]["schema"]
>

export const PLATFORM_SETTING_KEYS = Object.keys(
  platformSettingRegistry,
) as PlatformSettingKey[]

export const platformSettingKeySchema = z.enum(
  PLATFORM_SETTING_KEYS as [PlatformSettingKey, ...PlatformSettingKey[]],
)

export function isPlatformSettingKey(
  value: string,
): value is PlatformSettingKey {
  return value in platformSettingRegistry
}

/**
 * Parses a stored value, falling back to `fallback` when the row holds
 * something the current schema no longer accepts (e.g. after a range change).
 */
export function parsePlatformSetting<K extends PlatformSettingKey>(
  key: K,
  value: unknown,
  fallback: PlatformSettingValue<K>,
): PlatformSettingValue<K> {
  const result = platformSettingRegistry[key].schema.safeParse(value)
  return result.success ? (result.data as PlatformSettingValue<K>) : fallback
}
