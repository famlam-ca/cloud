import { openapi } from "@orpc/openapi"
import { toTRPCMeta } from "@orpc/trpc"
import { TRPCError } from "@trpc/server"
import { eq } from "drizzle-orm"
import * as z from "zod"

import { logActivity } from "@/modules/activity/services/activity"
import { releaseIpAddress } from "@/modules/networking/services/network"
import { adminProcedure, createTRPCRouter } from "@/server/api/init"
import { instanceStatusEnum, ipAllocationTable } from "@/server/db/schema"
import type { DB } from "@/server/db/utils"

import { adminActor, notFound } from "../../helpers"
import { loadKeaState } from "./network"

const allocationRowSchema = z.object({
  createdAt: z.date(),
  gateway: z.string(),
  id: z.string(),
  instance: z
    .object({
      deleted: z.boolean(),
      hostname: z.string(),
      id: z.string(),
      organization: z.object({ id: z.string(), name: z.string() }),
      status: z.enum(instanceStatusEnum.enumValues),
    })
    .nullable(),
  ipAddress: z.string(),
  isPrimary: z.boolean(),
  macAddress: z.string().nullable(),
  network: z.object({ id: z.string(), name: z.string() }),
  orphaned: z.boolean(),
})

async function listAllocations(
  db: DB,
): Promise<z.infer<typeof allocationRowSchema>[]> {
  const rows = await db.query.ipAllocationTable.findMany({
    orderBy: (a, { asc }) => asc(a.ipAddress),
    with: {
      instance: {
        columns: { deletedAt: true, hostname: true, id: true, status: true },
        with: { organization: { columns: { id: true, name: true } } },
      },
      network: { columns: { id: true, name: true } },
    },
  })

  return rows.map((row) => {
    const instance = row.instance
      ? {
          deleted: !!row.instance.deletedAt,
          hostname: row.instance.hostname,
          id: row.instance.id,
          organization: row.instance.organization,
          status: row.instance.status,
        }
      : null

    return {
      createdAt: row.createdAt,
      gateway: row.gateway,
      id: row.id,
      instance,
      ipAddress: row.ipAddress,
      isPrimary: row.isPrimary,
      macAddress: row.macAddress,
      network: row.network,
      // A pending deletion still owns its address until the worker releases
      // it, so only fully deleted (or missing) instances count as orphans.
      orphaned: !instance || instance.status === "deleted",
    }
  })
}

export const adminAllocationRouter = createTRPCRouter({
  list: adminProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "GET",
          path: "/admin/allocation/list",
          summary: "List every IP allocation",
          tags: ["Admin"],
        }),
      ),
    )
    .output(z.array(allocationRowSchema))
    .query(async ({ ctx }) => listAllocations(ctx.db)),

  reconcile: adminProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "GET",
          path: "/admin/allocation/reconcile",
          summary: "Compare allocations with Kea reservations",
          tags: ["Admin"],
        }),
      ),
    )
    .output(
      z.object({
        dhcpError: z.string().nullable(),
        orphanedAllocations: z.array(allocationRowSchema),
        strayReservations: z.array(
          z.object({
            hostname: z.string(),
            hwAddress: z.string(),
            ipAddress: z.string(),
          }),
        ),
      }),
    )
    .query(async ({ ctx }) => {
      const allocations = await listAllocations(ctx.db)
      const known = new Set(allocations.map((a) => a.ipAddress))

      let dhcpError: string | null = null
      let strayReservations: {
        hostname: string
        hwAddress: string
        ipAddress: string
      }[] = []

      try {
        const { reservations } = await loadKeaState()
        strayReservations = reservations
          .filter((r) => !known.has(r.ip_address))
          .map((r) => ({
            hostname: r.hostname,
            hwAddress: r.hw_address,
            ipAddress: r.ip_address,
          }))
      } catch (error) {
        dhcpError =
          error instanceof Error ? error.message : "OPNsense is unreachable"
      }

      return {
        dhcpError,
        orphanedAllocations: allocations.filter((a) => a.orphaned),
        strayReservations,
      }
    }),

  release: adminProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "POST",
          path: "/admin/allocation/{id}/release",
          summary: "Release an orphaned allocation and its DHCP reservation",
          tags: ["Admin"],
        }),
      ),
    )
    .input(z.object({ id: z.string() }))
    .output(z.object({ ipAddress: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const allocation = (await listAllocations(ctx.db)).find(
        (a) => a.id === input.id,
      )
      if (!allocation) notFound("Allocation")

      if (!allocation.orphaned) {
        throw new TRPCError({
          code: "CONFLICT",
          message: `${allocation.ipAddress} still belongs to ${allocation.instance?.hostname}. Delete the instance instead.`,
        })
      }

      await releaseIpAddress(allocation.ipAddress)
      await ctx.db
        .delete(ipAllocationTable)
        .where(eq(ipAllocationTable.id, allocation.id))

      await logActivity(ctx.db, "ip_allocation_released", {
        ...adminActor(ctx),
        metadata: { ipAddress: allocation.ipAddress },
        referenceId: allocation.id,
        referenceType: "platform",
      })

      return { ipAddress: allocation.ipAddress }
    }),

  releaseReservation: adminProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "POST",
          path: "/admin/allocation/release-reservation",
          summary: "Remove a Kea reservation that has no allocation",
          tags: ["Admin"],
        }),
      ),
    )
    .input(z.object({ ipAddress: z.ipv4() }))
    .output(z.object({ ipAddress: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const [held] = await ctx.db
        .select({ id: ipAllocationTable.id })
        .from(ipAllocationTable)
        .where(eq(ipAllocationTable.ipAddress, input.ipAddress))

      if (held) {
        throw new TRPCError({
          code: "CONFLICT",
          message: `${input.ipAddress} has an allocation; release that instead`,
        })
      }

      await releaseIpAddress(input.ipAddress)

      await logActivity(ctx.db, "ip_allocation_released", {
        ...adminActor(ctx),
        metadata: { ipAddress: input.ipAddress },
        referenceId: input.ipAddress,
        referenceType: "platform",
      })

      return { ipAddress: input.ipAddress }
    }),
})
