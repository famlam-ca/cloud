"use client"

import { toast } from "sonner"

import { api } from "@/lib/api/client"
import type { InstancePowerActionEnum } from "@/modules/instances/schemas/instance"

export const POWER_ACTION_LABELS: Record<
  InstancePowerActionEnum,
  { done: string; label: string; verb: string }
> = {
  reboot: { done: "Restart requested", label: "Restart", verb: "restart" },
  shutdown: {
    done: "Shutdown requested",
    label: "Shut down",
    verb: "shut down",
  },
  start: { done: "Start requested", label: "Start", verb: "start" },
  stop: { done: "Stop requested", label: "Force stop", verb: "stop" },
}

/**
 * Start, restart, shut down or stop an instance. Refreshes the instance, the
 * instance list and the instance's activity feed afterwards, so it works the
 * same from the list and from the detail page.
 */
export function useInstancePowerAction() {
  const utils = api.useUtils()

  function options(action: InstancePowerActionEnum) {
    const { done, verb } = POWER_ACTION_LABELS[action]

    return {
      onError(error: { message: string }) {
        toast.error(`Failed to ${verb} instance.`, {
          description: error.message,
        })
      },
      onSuccess(data: { id: string }) {
        toast.success(done)
        void utils.instance.get.invalidate({ id: data.id })
        void utils.instance.list.invalidate()
        void utils.activity.list.invalidate({
          instanceId: data.id,
          scope: "instance",
        })
      },
    }
  }

  const mutations = {
    reboot: api.instance.reboot.useMutation(options("reboot")),
    shutdown: api.instance.shutdown.useMutation(options("shutdown")),
    start: api.instance.start.useMutation(options("start")),
    stop: api.instance.stop.useMutation(options("stop")),
  }

  return {
    isPending: Object.values(mutations).some((mutation) => mutation.isPending),
    run(action: InstancePowerActionEnum, instanceId: string) {
      mutations[action].mutate({ id: instanceId })
    },
  }
}
