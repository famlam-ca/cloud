import { openapi } from "@orpc/openapi"
import { toTRPCMeta } from "@orpc/trpc"
import * as z from "zod"

import { createTRPCRouter, protectedProcedure } from "@/server/api/init"
import { assertCan } from "@/server/permissions/guard"
import { effectivePermissions } from "@/server/permissions/resolve"

export const accessRouter = createTRPCRouter({
  forInstance: protectedProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "GET",
          path: "/access/instance",
          summary: "List the current user's permissions on an instance",
          tags: ["Access"],
        }),
      ),
    )
    .input(z.object({ instanceId: z.string() }))
    .output(z.object({ permissions: z.array(z.string()) }))
    .query(async ({ ctx, input }) => {
      const access = await assertCan({
        instanceId: input.instanceId,
        organizationId: ctx.organizationId,
        permission: "instance:read",
        userId: ctx.session.user.id,
      })

      return {
        permissions: [...effectivePermissions(access, input.instanceId)],
      }
    }),
})
