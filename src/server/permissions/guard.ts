import { TRPCError } from "@trpc/server"

import { db } from "@/server/db"

import { loadAccessInput } from "./load"
import type { PermissionKey } from "./registry"
import type { AccessInput } from "./resolve"
import { can } from "./resolve"

/**
 * Called at top of procedure. It throws unless `userId` can do
 * `permission` in `organizationId`, and returns loaded access info so
 * caller can run more `can()` without another query.
 *
 * Pass `instanceId` for anything that belongs to an instance (firewall rules,
 * and later backups).
 *
 * Error rules:
 * - not a member, instance in another org, or no `instance:read` > NOT_FOUND
 * - can see it but lacks `permission` > FORBIDDEN
 */
export async function assertCan(args: {
  instanceId?: string
  notFoundMessage?: string
  organizationId: string
  permission: PermissionKey
  userId: string
}): Promise<AccessInput> {
  const notFound = new TRPCError({
    code: "NOT_FOUND",
    message:
      args.notFoundMessage ??
      (args.instanceId === undefined
        ? "Organization not found"
        : "Instance not found"),
  })

  const [access, instance] = await Promise.all([
    loadAccessInput({
      organizationId: args.organizationId,
      userId: args.userId,
    }),
    args.instanceId === undefined
      ? Promise.resolve(null)
      : db.query.instanceTable.findFirst({
          columns: { id: true },
          where: (i, { and, eq }) =>
            and(
              eq(i.id, args.instanceId ?? ""),
              eq(i.organizationId, args.organizationId),
            ),
        }),
  ])

  if (!access) throw notFound

  if (args.instanceId !== undefined) {
    const canSee =
      instance !== null &&
      instance !== undefined &&
      can(access, "instance:read", args.instanceId)
    if (!canSee) throw notFound
  }

  if (!can(access, args.permission, args.instanceId)) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: `Missing permission: ${args.permission}`,
    })
  }

  return access
}
