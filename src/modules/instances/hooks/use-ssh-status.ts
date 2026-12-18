"use client"

import { api } from "@/lib/api/client"
import type { Instance } from "@/modules/instances/schemas/instance"

const WAITING_INTERVAL_MS = 4000
const SETTLED_INTERVAL_MS = 30_000

/**
 * Whether `instance` accepts SSH connections, kept current while the page is
 * open: checked often until SSH answers, then now and then.
 */
export function useSshStatus(instance: Pick<Instance, "id" | "status">) {
  return api.instance.sshStatus.useQuery(
    { id: instance.id },
    {
      enabled: instance.status === "running",
      refetchInterval(query) {
        return query.state.data?.status === "starting"
          ? WAITING_INTERVAL_MS
          : SETTLED_INTERVAL_MS
      },
      // A restart makes the last answer wrong right away.
      staleTime: 0,
    },
  )
}
