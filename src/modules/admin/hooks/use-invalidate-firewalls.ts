"use client"

import { api } from "@/lib/api/client"

export function useInvalidateFirewalls() {
  const utils = api.useUtils()

  return () =>
    Promise.all([
      utils.admin.firewall.invalidate(),
      utils.admin.securityGroup.invalidate(),
      utils.admin.instance.invalidate(),
      utils.admin.overview.invalidate(),
    ])
}
