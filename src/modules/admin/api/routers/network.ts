import { openapi } from "@orpc/openapi"
import { toTRPCMeta } from "@orpc/trpc"
import { count, eq, isNull } from "drizzle-orm"
import * as z from "zod"

import { opnsenseClient } from "@/lib/opnsense"
import { logActivity } from "@/modules/activity/services/activity"
import { selectNetworkSchema } from "@/modules/networking/schemas/network"
import type {
  Lease,
  Reservation,
  Subnet,
} from "@/modules/networking/schemas/opnsense"
import {
  filterLeasesForVLAN,
  filterReservationsForVLAN,
  filterSubnetForVLAN,
} from "@/modules/networking/services/network"
import { adminProcedure, createTRPCRouter } from "@/server/api/init"
import {
  instanceTable,
  ipAllocationTable,
  networkTable,
} from "@/server/db/schema"

import { adminActor, notFound } from "../../helpers"

/** Inclusive size of a "a.b.c.x - a.b.c.y" Kea pool. */
function poolSize(pools: string) {
  const [start, end] = pools
    .split(" - ")
    .map((ip) => Number.parseInt(ip.trim().split(".")[3] ?? "", 10))
  return Number.isFinite(start) && Number.isFinite(end) ? end - start + 1 : 0
}

/** What Kea on OPNsense currently knows about the cloud VLAN. */
export async function loadKeaState() {
  const [subnetData, leaseData, reservationData] = await Promise.all([
    opnsenseClient.get("/kea/dhcpv4/search_subnet"),
    opnsenseClient.get("/kea/leases4/search"),
    opnsenseClient.get("/kea/dhcpv4/search_reservation"),
  ])

  const subnet: Subnet = filterSubnetForVLAN(subnetData.data.rows)
  const leases: Lease[] = filterLeasesForVLAN(leaseData.data.rows)
  const reservations: Reservation[] = filterReservationsForVLAN(
    reservationData.data.rows,
  )

  return { leases, reservations, subnet }
}

const dnsServerSchema = z.ipv4()

export const adminNetworkRouter = createTRPCRouter({
  dhcp: adminProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "GET",
          path: "/admin/network/dhcp",
          summary: "Live Kea DHCP state for the cloud VLAN",
          tags: ["Admin"],
        }),
      ),
    )
    .output(
      z.discriminatedUnion("ok", [
        z.object({
          leases: z.array(
            z.object({
              address: z.string(),
              expire: z.number(),
              hostname: z.string(),
              hwaddr: z.string(),
              reserved: z.boolean(),
            }),
          ),
          ok: z.literal(true),
          pools: z.string(),
          poolSize: z.number(),
          reservationCount: z.number(),
          subnet: z.string(),
        }),
        z.object({ error: z.string(), ok: z.literal(false) }),
      ]),
    )
    .query(async () => {
      try {
        const { leases, reservations, subnet } = await loadKeaState()
        const reservedIps = new Set(reservations.map((r) => r.ip_address))

        return {
          leases: leases.map((lease) => ({
            address: lease.address,
            expire: lease.expire,
            hostname: lease.hostname,
            hwaddr: lease.hwaddr,
            reserved: reservedIps.has(lease.address),
          })),
          ok: true as const,
          pools: subnet.pools,
          poolSize: poolSize(subnet.pools),
          reservationCount: reservations.length,
          subnet: subnet.subnet,
        }
      } catch (error) {
        return {
          error:
            error instanceof Error ? error.message : "OPNsense is unreachable",
          ok: false as const,
        }
      }
    }),

  list: adminProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "GET",
          path: "/admin/network/list",
          summary: "List networks with how much of each is in use",
          tags: ["Admin"],
        }),
      ),
    )
    .output(
      z.array(
        selectNetworkSchema.extend({
          allocationCount: z.number(),
          instanceCount: z.number(),
        }),
      ),
    )
    .query(async ({ ctx }) => {
      const [networks, allocations, instances] = await Promise.all([
        ctx.db.query.networkTable.findMany({
          orderBy: (n, { asc }) => asc(n.vlanId),
        }),
        ctx.db
          .select({ count: count(), id: ipAllocationTable.networkId })
          .from(ipAllocationTable)
          .groupBy(ipAllocationTable.networkId),
        ctx.db
          .select({ count: count(), id: instanceTable.networkId })
          .from(instanceTable)
          .where(isNull(instanceTable.deletedAt))
          .groupBy(instanceTable.networkId),
      ])

      return networks.map((network) => ({
        ...network,
        allocationCount:
          allocations.find((a) => a.id === network.id)?.count ?? 0,
        instanceCount: instances.find((i) => i.id === network.id)?.count ?? 0,
      }))
    }),

  update: adminProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "PUT",
          path: "/admin/network/{id}",
          summary: "Update a network's name, DNS servers or DHCP flag",
          tags: ["Admin"],
        }),
      ),
    )
    .input(
      z.object({
        dhcpEnabled: z.boolean().optional(),
        dnsServers: z.array(dnsServerSchema).min(1).max(4).optional(),
        id: z.string(),
        name: z.string().trim().min(1).max(40).optional(),
      }),
    )
    .output(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      // Gateway, subnet and VLAN mirror OPNsense, so they stay read-only here.
      const { id, ...values } = input
      const [network] = await ctx.db
        .update(networkTable)
        .set(values)
        .where(eq(networkTable.id, id))
        .returning()

      if (!network) notFound("Network")

      await logActivity(ctx.db, "network_updated", {
        ...adminActor(ctx),
        metadata: { name: network.name },
        referenceId: network.id,
        referenceType: "platform",
      })

      return { id: network.id }
    }),
})
