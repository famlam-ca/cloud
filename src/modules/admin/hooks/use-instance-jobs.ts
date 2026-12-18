"use client"

import * as React from "react"

import { api } from "@/lib/api/client"

const BUSY_INTERVAL_MS = 5000
const IDLE_INTERVAL_MS = 15_000

/**
 * Queue jobs of one instance, or of all of them. Reloads the instances when a
 * job moves on, because that is when the workers change their statuses.
 */
export function useInstanceJobs(instanceId?: string) {
  const utils = api.useUtils()
  const query = api.admin.instance.jobs.useQuery(
    { id: instanceId },
    {
      refetchInterval: ({ state }) =>
        state.data?.some((job) => job.state !== "failed" && !job.action)
          ? BUSY_INTERVAL_MS
          : IDLE_INTERVAL_MS,
      retry: false,
    },
  )

  const progress = query.data
    ?.map((job) => `${job.queue}:${job.jobId}:${job.state}`)
    .toSorted()
    .join()
  const lastProgress = React.useRef(progress)

  React.useEffect(() => {
    const previous = lastProgress.current
    lastProgress.current = progress
    if (previous === undefined || previous === progress) return

    void utils.admin.instance.list.invalidate()
    void utils.admin.instance.get.invalidate()
  }, [progress, utils])

  return query
}
