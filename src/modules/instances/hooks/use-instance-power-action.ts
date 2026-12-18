"use client"

import * as React from "react"

import type { ActionErrorLike } from "@/components/action-error"
import { api } from "@/lib/api/client"
import type { InstancePowerActionEnum } from "@/modules/instances/schemas/instance"

export const POWER_ACTION_LABELS: Record<
  InstancePowerActionEnum,
  { label: string; verb: string }
> = {
  reboot: { label: "Restart", verb: "restart" },
  shutdown: { label: "Shut down", verb: "shut down" },
  start: { label: "Start", verb: "start" },
  stop: { label: "Force stop", verb: "force stop" },
}

export type InstancePowerAction = ReturnType<typeof useInstancePowerAction>

/**
 * Start, restart, shut down or stop an instance. Works the same from the list
 * and from the detail page: `isPending` lasts until the instance shows its new
 * status, which is the confirmation, and `failure` is for showing inline where
 * the action was started. The next attempt clears it.
 */
export function useInstancePowerAction() {
  const utils = api.useUtils()
  // `isPending` is only true from the next render on, too late to stop the
  // second click of a quick double click.
  const isRunning = React.useRef(false)
  const [failure, setFailure] = React.useState<{
    action: InstancePowerActionEnum
    error: ActionErrorLike
  } | null>(null)

  async function refresh(id: string) {
    void utils.activity.list.invalidate({ instanceId: id, scope: "instance" })
    await Promise.all([
      utils.instance.get.invalidate({ id }),
      utils.instance.list.invalidate(),
    ])
  }

  function options(action: InstancePowerActionEnum) {
    return {
      onError(error: ActionErrorLike, variables: { id: string }) {
        setFailure({ action, error })
        // Usually the status on screen was out of date.
        void refresh(variables.id)
      },
      onSettled() {
        isRunning.current = false
      },
      onSuccess: (data: { id: string }) => refresh(data.id),
    }
  }

  const mutations = {
    reboot: api.instance.reboot.useMutation(options("reboot")),
    shutdown: api.instance.shutdown.useMutation(options("shutdown")),
    start: api.instance.start.useMutation(options("start")),
    stop: api.instance.stop.useMutation(options("stop")),
  }
  const isPending = Object.values(mutations).some(
    (mutation) => mutation.isPending,
  )

  return {
    clearFailure: () => setFailure(null),
    failure,
    isPending,
    run(
      action: InstancePowerActionEnum,
      instanceId: string,
      { onSuccess }: { onSuccess?: () => void } = {},
    ) {
      if (isRunning.current) return
      isRunning.current = true
      setFailure(null)
      mutations[action].mutate({ id: instanceId }, { onSuccess })
    },
  }
}
