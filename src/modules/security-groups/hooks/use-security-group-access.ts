"use client"

import { api } from "@/lib/api/client"

/** What the signed-in member may do with the organization's security groups. */
export function useSecurityGroupAccess() {
  const [access] = api.access.forOrg.useSuspenseQuery()
  const has = (permission: (typeof access.permissions)[number]) =>
    access.permissions.includes(permission)

  return {
    canCreate: has("securityGroup:create"),
    canDelete: has("securityGroup:delete"),
    canRead: has("securityGroup:read"),
    canUpdate: has("securityGroup:update"),
  }
}
