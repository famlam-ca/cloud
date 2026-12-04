import { forbidden } from "next/navigation"

import { api } from "@/lib/api/server"

import type { PermissionKey } from "./registry"

/**
 * Renders the nearest `forbidden.tsx` if missing permission.
 * An instance the user can't see at all still throws NOT_FOUND from the API.
 *
 * Note: `prefetch` swallows errors, so a page that only prefetches would render empty.
 */
export async function requireInstancePermission(
  instanceId: string,
  permission: PermissionKey,
) {
  const { permissions } = await api.access.forInstance({ instanceId })
  if (!permissions.includes(permission)) forbidden()
}

/**
 * Like `requireInstancePermission`, for organization-wide pages (members,
 * ...). Put a `forbidden.tsx` next to the page that shows
 * `<PermissionDenied permission="..." />`.
 */
export async function requireOrgPermission(permission: PermissionKey) {
  const { permissions } = await api.access.forOrg()
  if (!permissions.includes(permission)) forbidden()
}

/** Like `requireOrgPermission`, but any one of the permissions is enough. */
export async function requireAnyOrgPermission(
  permissions: readonly PermissionKey[],
) {
  const { permissions: held } = await api.access.forOrg()
  if (!permissions.some((p) => held.includes(p))) forbidden()
}
