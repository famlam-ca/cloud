"use client"

import type { inferRouterOutputs } from "@trpc/server"

import { api } from "@/lib/api/client"
import type { AppRouter } from "@/server/api/root"

import type { CreateInstanceValues } from "./steps"

type Outputs = inferRouterOutputs<AppRouter>

interface CatalogLists {
  operatingSystems: Outputs["operatingSystem"]["list"] | undefined
  resourcePlans: Outputs["resourcePlan"]["list"] | undefined
  sshKeys: Outputs["sshKey"]["list"] | undefined
}

export type InstanceSelection = ReturnType<typeof resolveSelection>

/**
 * The choices a user can still pick, and the form fields and selection keys
 * they belong to. Used to send the user back when a choice disappears.
 */
export const SELECTABLE_FIELDS = [
  {
    field: "sshKeyId",
    key: "sshKey",
    unavailable: "This SSH key no longer exists. Choose another one.",
  },
  {
    field: "operatingSystemId",
    key: "operatingSystem",
    unavailable: "This image is no longer available. Choose another one.",
  },
  {
    field: "resourcePlanId",
    key: "plan",
    unavailable: "This plan is no longer available. Choose another one.",
  },
] as const

/**
 * Resolves the ids picked in the form to the catalog entries behind them.
 * Entries that were retired or deleted since they were picked resolve to
 * `undefined`, like ones that were never picked.
 */
export function resolveSelection(
  values: Partial<CreateInstanceValues>,
  lists: CatalogLists,
) {
  return {
    operatingSystem: lists.operatingSystems?.find(
      (os) =>
        os.id === values.operatingSystemId &&
        os.status === "active" &&
        Boolean(os.release?.family),
    ),
    plan: lists.resourcePlans?.find(
      (plan) => plan.id === values.resourcePlanId && plan.status === "active",
    ),
    sshKey: lists.sshKeys?.find((key) => key.id === values.sshKeyId),
  }
}

/**
 * The form values with every choice that doesn't resolve emptied, so a step
 * whose pick disappeared (or whose list hasn't loaded) counts as unfilled.
 */
export function chosenValues(
  values: Partial<CreateInstanceValues>,
  selection: InstanceSelection,
): Partial<CreateInstanceValues> {
  return {
    ...values,
    operatingSystemId: selection.operatingSystem?.id ?? "",
    resourcePlanId: selection.plan?.id ?? "",
    sshKeyId: selection.sshKey?.id ?? "",
  }
}

/** Picked ids that no longer resolve to something the user can choose. */
export function unavailableFields(
  values: Partial<CreateInstanceValues>,
  selection: Partial<InstanceSelection>,
) {
  return SELECTABLE_FIELDS.filter(
    ({ field, key }) => Boolean(values[field]) && !selection[key],
  )
}

/** Suspends until the catalog lists are loaded. */
export function useInstanceSelection(values: Partial<CreateInstanceValues>) {
  const [sshKeys] = api.sshKey.list.useSuspenseQuery()
  const [operatingSystems] = api.operatingSystem.list.useSuspenseQuery()
  const [resourcePlans] = api.resourcePlan.list.useSuspenseQuery()

  return resolveSelection(values, { operatingSystems, resourcePlans, sshKeys })
}

/**
 * Like `useInstanceSelection`, but never suspends or throws: while a list is
 * loading or has failed, its choice resolves to `undefined`. For code that
 * sits outside the boxes that show those lists, such as the form's gating.
 */
export function useLoadedInstanceSelection(
  values: Partial<CreateInstanceValues>,
) {
  const sshKeys = api.sshKey.list.useQuery()
  const operatingSystems = api.operatingSystem.list.useQuery()
  const resourcePlans = api.resourcePlan.list.useQuery()

  return resolveSelection(values, {
    operatingSystems: operatingSystems.data,
    resourcePlans: resourcePlans.data,
    sshKeys: sshKeys.data,
  })
}
