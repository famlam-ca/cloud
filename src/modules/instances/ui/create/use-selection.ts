"use client"

import { api } from "@/lib/api/client"

import type { CreateInstanceValues } from "./steps"

/** Resolves the ids picked in the form to the catalog entries behind them. */
export function useInstanceSelection(values: Partial<CreateInstanceValues>) {
  const [sshKeys] = api.sshKey.list.useSuspenseQuery()
  const [operatingSystems] = api.operatingSystem.list.useSuspenseQuery()
  const [resourcePlans] = api.resourcePlan.list.useSuspenseQuery()

  return {
    operatingSystem: operatingSystems.find(
      (os) => os.id === values.operatingSystemId,
    ),
    plan: resourcePlans.find((plan) => plan.id === values.resourcePlanId),
    sshKey: sshKeys.find((key) => key.id === values.sshKeyId),
  }
}
