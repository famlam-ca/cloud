import { openapi } from "@orpc/openapi"
import { toTRPCMeta } from "@orpc/trpc"
import { TRPCError } from "@trpc/server"
import * as z from "zod"

import { logActivity } from "@/modules/activity/services/activity"
import {
  platformSettingKeySchema,
  platformSettingRegistry,
} from "@/modules/platform-settings/schemas/platform-setting"
import {
  getPlatformSetting,
  listPlatformSettings,
  resetPlatformSetting,
  setPlatformSetting,
} from "@/modules/platform-settings/services/platform-setting"
import { adminProcedure, createTRPCRouter } from "@/server/api/init"

import { adminActor } from "../../helpers"

const settingValueSchema = z.union([z.boolean(), z.number()])

function display(value: unknown) {
  if (typeof value === "boolean") return value ? "on" : "off"
  return String(value)
}

export const adminSettingsRouter = createTRPCRouter({
  list: adminProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "GET",
          path: "/admin/settings",
          summary: "Every platform setting with its effective value",
          tags: ["Admin"],
        }),
      ),
    )
    .output(
      z.array(
        z.object({
          default: settingValueSchema,
          isDefault: z.boolean(),
          key: platformSettingKeySchema,
          updatedAt: z.date().nullable(),
          updatedBy: z.string().nullable(),
          value: settingValueSchema,
        }),
      ),
    )
    .query(async ({ ctx }) => await listPlatformSettings(ctx.db)),

  reset: adminProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "POST",
          path: "/admin/settings/{key}/reset",
          summary: "Return a setting to its default",
          tags: ["Admin"],
        }),
      ),
    )
    .input(z.object({ key: platformSettingKeySchema }))
    .output(z.object({ value: settingValueSchema }))
    .mutation(async ({ ctx, input }) => {
      const before = await getPlatformSetting(input.key, ctx.db)
      const value = await resetPlatformSetting(ctx.db, input.key)

      if (before !== value) {
        await logActivity(ctx.db, "platform_setting_updated", {
          ...adminActor(ctx),
          metadata: {
            from: display(before),
            key: input.key,
            label: platformSettingRegistry[input.key].label,
            to: display(value),
          },
          referenceId: input.key,
          referenceType: "platform",
        })
      }

      return { value }
    }),

  update: adminProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "PUT",
          path: "/admin/settings/{key}",
          summary: "Change a platform setting",
          tags: ["Admin"],
        }),
      ),
    )
    .input(
      z.object({ key: platformSettingKeySchema, value: settingValueSchema }),
    )
    .output(z.object({ value: settingValueSchema }))
    .mutation(async ({ ctx, input }) => {
      const parsed = platformSettingRegistry[input.key].schema.safeParse(
        input.value,
      )
      if (!parsed.success) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: parsed.error.issues[0]?.message ?? "Invalid value",
        })
      }

      const before = await getPlatformSetting(input.key, ctx.db)
      const value = await setPlatformSetting(
        ctx.db,
        input.key,
        parsed.data,
        ctx.session.user.id,
      )

      if (before !== value) {
        await logActivity(ctx.db, "platform_setting_updated", {
          ...adminActor(ctx),
          metadata: {
            from: display(before),
            key: input.key,
            label: platformSettingRegistry[input.key].label,
            to: display(value),
          },
          referenceId: input.key,
          referenceType: "platform",
        })
      }

      return { value }
    }),
})
