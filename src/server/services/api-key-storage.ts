import { inArray } from "drizzle-orm"

import { getRedisClient } from "@/lib/redis"
import { apikey as apikeyTable } from "@/server/db/schema"
import type { DB } from "@/server/db/utils"

export async function purgeApiKeys(
  db: DB,
  keys: { id: string; key: string; referenceId: string }[],
) {
  if (keys.length === 0) return

  const redis = getRedisClient()
  const redisKeys = keys.flatMap((k) => [
    `api-key:${k.key}`,
    `api-key:by-id:${k.id}`,
    `api-key:by-ref:${k.referenceId}`,
  ])
  await redis.del([...new Set(redisKeys)])

  await db.delete(apikeyTable).where(
    inArray(
      apikeyTable.id,
      keys.map((k) => k.id),
    ),
  )
}
