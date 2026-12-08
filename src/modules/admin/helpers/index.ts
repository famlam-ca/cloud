import { TRPCError } from "@trpc/server"

import type { User } from "@/server/auth/utils"

/** Actor fields for activity logged by a platform admin. */
export function adminActor(ctx: { session: { user: User } }) {
  return {
    actorId: ctx.session.user.id,
    actorSnapshot: ctx.session.user,
    actorType: "user" as const,
    channel: "api" as const,
  }
}

export function notFound(what: string): never {
  throw new TRPCError({
    code: "NOT_FOUND",
    message: `${what} not found`,
  })
}

/** Runs a health probe and reports how long it took instead of throwing. */
export async function probe(
  check: () => Promise<string | null | undefined>,
): Promise<{ detail: string | null; latencyMs: number; ok: boolean }> {
  const start = performance.now()
  try {
    const detail = await check()
    return {
      detail: detail ?? null,
      latencyMs: Math.round(performance.now() - start),
      ok: true,
    }
  } catch (error) {
    return {
      detail: error instanceof Error ? error.message : "Unknown error",
      latencyMs: Math.round(performance.now() - start),
      ok: false,
    }
  }
}
