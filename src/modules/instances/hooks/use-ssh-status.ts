"use client"

import { useQueryClient } from "@tanstack/react-query"
import { getQueryKey } from "@trpc/react-query"
import * as React from "react"

import { api } from "@/lib/api/client"
import type { Instance } from "@/modules/instances/schemas/instance"

const WAITING_INTERVAL_MS = 4000
const SETTLED_INTERVAL_MS = 30_000

/**
 * Whether `instance` accepts SSH connections, kept current while the page is
 * open: checked often until SSH answers, then now and then.
 */
export function useSshStatus(instance: Pick<Instance, "id" | "status">) {
  const queryClient = useQueryClient()
  const isRunning = instance.status === "running"

  const query = api.instance.sshStatus.useQuery(
    { id: instance.id },
    {
      enabled: isRunning,
      refetchInterval({ state }) {
        return state.data?.status === "starting"
          ? WAITING_INTERVAL_MS
          : SETTLED_INTERVAL_MS
      },
      // The SSH server can stop at any time, so always check on page load.
      staleTime: 0,
    },
  )

  // Forget the answer from before a restart or stop, or it would show again
  // once the instance runs, until the first new check comes back. Resets the
  // query itself because `utils.….reset()` also fetches again while another
  // component on the page still has the query enabled.
  React.useEffect(() => {
    if (isRunning) return
    const queryKey = getQueryKey(
      api.instance.sshStatus,
      { id: instance.id },
      "query",
    )
    queryClient.getQueryCache().find({ queryKey })?.reset()
  }, [instance.id, isRunning, queryClient])

  return query
}
