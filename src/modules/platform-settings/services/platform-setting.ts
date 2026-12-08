import { eq, inArray } from "drizzle-orm"

import { env } from "@/env"
import type {
  PlatformSettingKey,
  PlatformSettingValue,
} from "@/modules/platform-settings/schemas/platform-setting"
import {
  PLATFORM_SETTING_KEYS,
  parsePlatformSetting,
  platformSettingRegistry,
} from "@/modules/platform-settings/schemas/platform-setting"
import { db as defaultDb } from "@/server/db"
import { platformSettingTable } from "@/server/db/schema"
import type { DB } from "@/server/db/utils"

/**
 * Defaults that come from the environment rather than the registry, so an
 * existing deployment keeps behaving the same until an admin changes it.
 */
function defaultFor<K extends PlatformSettingKey>(
  key: K,
): PlatformSettingValue<K> {
  if (key === "backups.keepLast") {
    return env.BACKUP_KEEP_LAST as PlatformSettingValue<K>
  }
  return platformSettingRegistry[key].default as PlatformSettingValue<K>
}

export async function getPlatformSetting<K extends PlatformSettingKey>(
  key: K,
  db: DB = defaultDb,
): Promise<PlatformSettingValue<K>> {
  const [row] = await db
    .select({ value: platformSettingTable.value })
    .from(platformSettingTable)
    .where(eq(platformSettingTable.key, key))

  const fallback = defaultFor(key)
  return row ? parsePlatformSetting(key, row.value, fallback) : fallback
}

export type PlatformSettingEntry = {
  [K in PlatformSettingKey]: {
    default: PlatformSettingValue<K>
    isDefault: boolean
    key: K
    updatedAt: Date | null
    updatedBy: string | null
    value: PlatformSettingValue<K>
  }
}[PlatformSettingKey]

/** Every setting with its effective value and where it came from. */
export async function listPlatformSettings(
  db: DB = defaultDb,
): Promise<PlatformSettingEntry[]> {
  const rows = await db
    .select()
    .from(platformSettingTable)
    .where(inArray(platformSettingTable.key, PLATFORM_SETTING_KEYS))

  const byKey = new Map(rows.map((r) => [r.key, r]))

  return PLATFORM_SETTING_KEYS.map((key) => {
    const row = byKey.get(key)
    const fallback = defaultFor(key)
    return {
      default: fallback,
      isDefault: !row,
      key,
      updatedAt: row?.updatedAt ?? null,
      updatedBy: row?.updatedBy ?? null,
      value: row ? parsePlatformSetting(key, row.value, fallback) : fallback,
    } as PlatformSettingEntry
  })
}

export async function setPlatformSetting<K extends PlatformSettingKey>(
  db: DB,
  key: K,
  value: unknown,
  updatedBy: string,
): Promise<PlatformSettingValue<K>> {
  const parsed = platformSettingRegistry[key].schema.parse(
    value,
  ) as PlatformSettingValue<K>

  await db
    .insert(platformSettingTable)
    .values({ key, updatedBy, value: parsed })
    .onConflictDoUpdate({
      set: { updatedAt: new Date(), updatedBy, value: parsed },
      target: platformSettingTable.key,
    })

  return parsed
}

/** Drops the override so the setting falls back to its default. */
export async function resetPlatformSetting(db: DB, key: PlatformSettingKey) {
  await db.delete(platformSettingTable).where(eq(platformSettingTable.key, key))
  return defaultFor(key)
}
