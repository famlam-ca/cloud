import type { InstanceListItem } from "@/modules/instances/schemas/instance"

export const SORTS = {
  name: {
    compare: (a: InstanceListItem, b: InstanceListItem) =>
      a.hostname.localeCompare(b.hostname, undefined, { numeric: true }),
    label: "Name (A–Z)",
  },
  newest: {
    compare: (a: InstanceListItem, b: InstanceListItem) =>
      (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0),
    label: "Newest first",
  },
  oldest: {
    compare: (a: InstanceListItem, b: InstanceListItem) =>
      (a.createdAt?.getTime() ?? 0) - (b.createdAt?.getTime() ?? 0),
    label: "Oldest first",
  },
} as const

export type SortKey = keyof typeof SORTS
