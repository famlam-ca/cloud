/**
 * `adminProcedure` is for the admin area in the browser only: a platform
 * admin's session gets in, a non-admin and any API key (even an admin's) do
 * not. API keys keep working on ordinary procedures.
 */
import { describe, expect, it, vi } from "vite-plus/test"

import {
  adminProcedure,
  createCallerFactory,
  createTRPCRouter,
  protectedProcedure,
} from "@/server/api/init"

vi.mock("@/server/auth", () => ({ auth: { api: {} } }))
vi.mock("@/server/db", () => ({ db: {} }))
vi.mock("@/server/auth/organization", () => ({
  resolveActiveOrganizationId: async () => "org-1",
}))
vi.mock("@/modules/api-keys/queries/api-key", () => ({
  getApiKeyFromHeaders: async (headers: Headers) => ({
    apiKey: headers.get("x-api-key")
      ? { creatorUserId: "admin-1", id: "key-1", referenceId: "org-1" }
      : null,
  }),
}))

const users = {
  "admin-1": { banned: false, id: "admin-1", name: "Admin", role: "admin" },
  "user-1": { banned: false, id: "user-1", name: "User", role: "user" },
}

const router = createTRPCRouter({
  admin: adminProcedure.query(() => "admin"),
  ordinary: protectedProcedure.query(({ ctx }) => ctx.viaApiKey),
})

function caller(as: { apiKey: true } | { session: keyof typeof users }) {
  const db = {
    query: {
      user: { findFirst: async () => users["admin-1"] },
    },
  }

  return createCallerFactory(router)({
    db,
    headers: new Headers("apiKey" in as ? { "x-api-key": "secret" } : {}),
    session:
      "session" in as
        ? {
            session: { activeOrganizationId: "org-1", userId: as.session },
            user: users[as.session],
          }
        : null,
  } as never)
}

describe("adminProcedure", () => {
  it("lets a platform admin's session in", async () => {
    await expect(caller({ session: "admin-1" }).admin()).resolves.toBe("admin")
  })

  it("refuses a session without the admin role", async () => {
    await expect(caller({ session: "user-1" }).admin()).rejects.toMatchObject({
      code: "FORBIDDEN",
    })
  })

  it("refuses an API key even when its creator is a platform admin", async () => {
    await expect(caller({ apiKey: true }).admin()).rejects.toMatchObject({
      code: "FORBIDDEN",
      message: "API keys cannot use the admin area",
    })
  })

  it("still accepts that API key on ordinary procedures", async () => {
    await expect(caller({ apiKey: true }).ordinary()).resolves.toBe(true)
  })
})
