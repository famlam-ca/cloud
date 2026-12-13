"use client"

import { api } from "@/lib/api/client"

export function useSshKeyAccess() {
  const [access] = api.access.forOrg.useSuspenseQuery()
  const has = (permission: (typeof access.permissions)[number]) =>
    access.permissions.includes(permission)

  return {
    canCreate: has("sshKey:create"),
    canDelete: has("sshKey:delete"),
  }
}
