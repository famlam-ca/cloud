import type { Icon } from "@tabler/icons-react"
import {
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
  IconPower,
  IconRefresh,
} from "@tabler/icons-react"

import type { InstancePowerActionEnum } from "@/modules/instances/schemas/instance"

/** Power actions in menu order, with their icons. */
export const POWER_ACTIONS: { action: InstancePowerActionEnum; icon: Icon }[] =
  [
    { action: "start", icon: IconPlayerPlayFilled },
    { action: "reboot", icon: IconRefresh },
    { action: "shutdown", icon: IconPower },
    { action: "stop", icon: IconPlayerStopFilled },
  ]
