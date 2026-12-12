import { TRPCError } from "@trpc/server"
import { forbidden, notFound } from "next/navigation"
import { cache } from "react"

import { api } from "@/lib/api/server"

import type { PermissionKey } from "./registry"

/**
 * The API answers NOT_FOUND for resources the user can not see at all,
 * so the page renders the 404 instead of an error.
 */
async function orNotFound<T>(promise: Promise<T>): Promise<T> {
  try {
    return await promise
  } catch (error) {
    if (error instanceof TRPCError && error.code === "NOT_FOUND") notFound()
    throw error
  }
}

/**
 * Loads an instance for the page, or renders the 404 if it does not exist or
 * the user can not see it. Use it in `generateMetadata`.
 */
export async function getInstanceOrNotFound(instanceId: string) {
  return orNotFound(api.instance.get({ id: instanceId }))
}

/**
 * Loads a security group of the active organization for the page, or renders
 * the 404 if it does not exist or belongs to another organization.
 */
export async function getSecurityGroupOrNotFound(securityGroupId: string) {
  return orNotFound(api.securityGroup.get({ id: securityGroupId }))
}

/**
 * Renders the nearest `forbidden.tsx` if missing permission.
 * An instance the user can not see at all renders the 404 instead.
 *
 * Note: `prefetch` swallows errors, so a page that only prefetches would render empty.
 */
export async function requireInstancePermission(
  instanceId: string,
  permission: PermissionKey,
) {
  const { permissions } = await orNotFound(
    api.access.forInstance({ instanceId }),
  )
  if (!permissions.includes(permission)) forbidden()
}

/**
 * Like `requireInstancePermission`, for organization-wide pages (members,
 * ...). Put a `forbidden.tsx` next to the page that shows
 * `<PermissionDenied permission="..." />`.
 */
export async function requireOrgPermission(permission: PermissionKey) {
  await requireAllOrgPermissions([permission])
}

/** Like `requireOrgPermission`, but every one of the permissions is needed. */
export async function requireAllOrgPermissions(
  permissions: readonly PermissionKey[],
) {
  const { permissions: held } = await api.access.forOrg()
  if (!permissions.every((p) => held.includes(p))) forbidden()
}

/** Like `requireOrgPermission`, but any one of the permissions is enough. */
export async function requireAnyOrgPermission(
  permissions: readonly PermissionKey[],
) {
  const { permissions: held } = await api.access.forOrg()
  if (!permissions.some((p) => held.includes(p))) forbidden()
}

/**
 * Whether the instance list is of any use to the user: they hold
 * `instance:read` org-wide, or on at least one instance through an
 * instance-scoped binding or override.
 */
export const canSeeAnyInstance = cache(async () => {
  const { permissions } = await api.access.forOrg()
  if (permissions.includes("instance:read")) return true
  const { items } = await api.instance.list({ limit: 1 })
  return items.length > 0
})

/** Renders the nearest `forbidden.tsx` unless `canSeeAnyInstance`. */
export async function requireAnyInstanceAccess() {
  if (!(await canSeeAnyInstance())) forbidden()
}
