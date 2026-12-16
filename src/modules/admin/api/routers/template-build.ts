import * as z from "zod"

import { adminProcedure, createTRPCRouter } from "@/server/api/init"

import { adminActor } from "../../helpers"
import {
  startTemplateBuildInputSchema,
  templateBuildOptionsSchema,
} from "../../schemas/template-build"
import {
  getTemplateBuildOptions,
  startTemplateBuild,
} from "../../services/template-build"

export const adminTemplateBuildRouter = createTRPCRouter({
  options: adminProcedure
    .input(z.object({ id: z.string() }))
    .output(templateBuildOptionsSchema)
    .query(async ({ ctx, input }) => {
      return await getTemplateBuildOptions(ctx.db, input.id)
    }),

  start: adminProcedure
    .input(startTemplateBuildInputSchema)
    .output(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      return await startTemplateBuild(ctx.db, input, adminActor(ctx))
    }),
})
