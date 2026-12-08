import type { ApiKey } from "@better-auth/api-key"
import { and, eq } from "drizzle-orm"

import { GLOBAL_API_KEY_CONFIG_ID } from "@/constants/auth"
import { auth } from "@/server/auth"
import { db } from "@/server/db"
import {
  apiKeyCreatorTable,
  member as organizationMemberTable,
} from "@/server/db/schema"

export type VerifiedApiKey = Omit<ApiKey, "key"> & {
  /** The user whose identity and permissions requests with this key use. */
  creatorUserId: string
}

/**
 * The creator of a key, but only while they are still a member of the key's
 * organization. A key whose creator left (or was removed) has no owner and
 * must not authenticate.
 */
export async function getActiveKeyCreator(
  apiKeyId: string,
  organizationId: string,
) {
  const [row] = await db
    .select({ userId: apiKeyCreatorTable.userId })
    .from(apiKeyCreatorTable)
    .innerJoin(
      organizationMemberTable,
      and(
        eq(organizationMemberTable.userId, apiKeyCreatorTable.userId),
        eq(organizationMemberTable.organizationId, organizationId),
      ),
    )
    .where(eq(apiKeyCreatorTable.apiKeyId, apiKeyId))
    .limit(1)

  return row?.userId ?? null
}

export async function getApiKeyFromHeaders(
  headers: Headers,
  throwError = true,
): Promise<{ apiKey: VerifiedApiKey | null }> {
  const header = headers.get("x-api-key")
  const { key } = header
    ? await auth.api.verifyApiKey({
        body: {
          configId: GLOBAL_API_KEY_CONFIG_ID,
          key: header,
        },
      })
    : { key: null }

  const creatorUserId = key
    ? await getActiveKeyCreator(key.id, key.referenceId)
    : null

  if (!key || !creatorUserId) {
    if (throwError) throw new Error("Invalid API key")
    return { apiKey: null }
  }

  return { apiKey: { ...key, creatorUserId } }
}
