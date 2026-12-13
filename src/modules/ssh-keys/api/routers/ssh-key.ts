import { openapi } from "@orpc/openapi"
import { toTRPCMeta } from "@orpc/trpc"
import { TRPCError } from "@trpc/server"
import { and, asc, eq, inArray, isNull, notInArray } from "drizzle-orm"
import { randomUUID } from "node:crypto"
import * as z from "zod"

import { logActivity } from "@/modules/activity/services/activity"
import {
  generateSSHKeySchema,
  importSSHKeySchema,
  selectSSHKeySchema,
  sshKeyListItemSchema,
} from "@/modules/ssh-keys/schemas/ssh-key"
import type { ParsedSSHPublicKey } from "@/modules/ssh-keys/services/ssh-key"
import {
  buildEd25519PublicKeyBlob,
  buildOpenSSHEd25519PrivateKey,
  buildOpenSSHRSAPrivateKey,
  buildRSAPublicKeyBlob,
  fingerprintSSHPublicKey,
  formatSSHKeyName,
  formatSSHPublicKey,
  generateEd25519KeyPair,
  generateRsaKeyPair,
  parseSSHPublicKey,
} from "@/modules/ssh-keys/services/ssh-key"
import { createTRPCRouter, protectedProcedure } from "@/server/api/init"
import {
  instanceSSHKeyTable,
  instanceTable,
  sshKeyTable,
} from "@/server/db/schema"
import { isUniqueConstraintError } from "@/server/db/utils"
import { assertCan } from "@/server/permissions/guard"
import { instanceFilter } from "@/server/permissions/resolve"

export const sshKeyRouter = createTRPCRouter({
  delete: protectedProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "DELETE",
          path: "/sshkey/{id}",
          summary: "Delete an SSH key",
          tags: ["SSH Keys"],
        }),
      ),
    )
    .input(z.object({ id: z.string().uuid() }))
    .output(z.object({ success: z.boolean() }))
    .mutation(async ({ ctx, input }) => {
      await assertCan({
        organizationId: ctx.organizationId,
        permission: "sshKey:delete",
        userId: ctx.session.session.userId,
      })

      const [sshKey] = await ctx.db
        .delete(sshKeyTable)
        .where(
          and(
            eq(sshKeyTable.id, input.id),
            eq(sshKeyTable.organizationId, ctx.organizationId),
          ),
        )
        .returning()

      if (!sshKey) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "SSH key not found",
        })
      }

      await logActivity(ctx.db, "ssh_key_deleted", {
        actorId: ctx.session.session.userId,
        actorSnapshot: ctx.session.user,
        actorType: "user",
        channel: "api",
        metadata: {},
        organizationId: ctx.organizationId,
        referenceId: sshKey.id,
        referenceType: "ssh_key",
      })

      return { success: true }
    }),

  generate: protectedProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "POST",
          path: "/sshkey/generate",
          summary: "Generate a new SSH key",
          tags: ["SSH Keys"],
        }),
      ),
    )
    .input(generateSSHKeySchema)
    .output(z.object({ ...selectSSHKeySchema.shape, privateKey: z.string() }))
    .mutation(async ({ ctx, input }) => {
      await assertCan({
        organizationId: ctx.organizationId,
        permission: "sshKey:create",
        userId: ctx.session.session.userId,
      })

      const name = formatSSHKeyName(input.name)

      let publicKeyString: string
      let fingerprint: string
      let privateKeyPem: string

      if (input.type === "ed25519") {
        const { privateKey, publicKey } = await generateEd25519KeyPair()

        const jwkPub = publicKey.export({ format: "jwk" })
        if (!jwkPub.x) {
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "Invalid public JWK",
          })
        }
        const pubKeyBuffer = Buffer.from(jwkPub.x, "base64url")

        const blob = buildEd25519PublicKeyBlob(pubKeyBuffer)
        publicKeyString = formatSSHPublicKey("ssh-ed25519", blob, name)
        fingerprint = fingerprintSSHPublicKey(blob)

        const jwkPriv = privateKey.export({ format: "jwk" })
        if (!jwkPriv.d) {
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "Invalid private JWK",
          })
        }
        const privateKeySeed = Buffer.from(jwkPriv.d, "base64url")

        privateKeyPem = buildOpenSSHEd25519PrivateKey(
          pubKeyBuffer,
          privateKeySeed,
          name,
        )
      } else {
        const { privateKey, publicKey } = await generateRsaKeyPair(4096)

        const jwkPub = publicKey.export({ format: "jwk" })
        if (!jwkPub.n || !jwkPub.e) {
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "Invalid public JWK",
          })
        }
        const nBuf = Buffer.from(jwkPub.n, "base64url")
        const eBuf = Buffer.from(jwkPub.e, "base64url")

        const blob = buildRSAPublicKeyBlob(nBuf, eBuf)
        publicKeyString = formatSSHPublicKey("ssh-rsa", blob, name)
        fingerprint = fingerprintSSHPublicKey(blob)

        const jwkPriv = privateKey.export({ format: "jwk" })
        if (!jwkPriv.d || !jwkPriv.p || !jwkPriv.q || !jwkPriv.qi) {
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "Invalid private JWK",
          })
        }
        const dBuf = Buffer.from(jwkPriv.d, "base64url")
        const pBuf = Buffer.from(jwkPriv.p, "base64url")
        const qBuf = Buffer.from(jwkPriv.q, "base64url")
        const iqmpBuf = Buffer.from(jwkPriv.qi, "base64url")

        privateKeyPem = buildOpenSSHRSAPrivateKey(
          nBuf,
          eBuf,
          dBuf,
          pBuf,
          qBuf,
          iqmpBuf,
          name,
        )
      }

      try {
        const [sshKey] = await ctx.db
          .insert(sshKeyTable)
          .values({
            comment: input.comment,
            fingerprint,
            id: randomUUID(),
            name,
            organizationId: ctx.organizationId,
            publicKey: publicKeyString,
            type: input.type,
            userId: ctx.session.session.userId,
          })
          .returning()

        await logActivity(ctx.db, "ssh_key_generated", {
          actorId: ctx.session.session.userId,
          actorSnapshot: ctx.session.user,
          actorType: "user",
          channel: "api",
          metadata: {},
          organizationId: ctx.organizationId,
          referenceId: sshKey.id,
          referenceType: "ssh_key",
        })

        return {
          ...sshKey,
          privateKey: privateKeyPem,
        }
      } catch (error) {
        if (isUniqueConstraintError(error, "ssh_key_name_idx")) {
          throw new TRPCError({
            code: "CONFLICT",
            message: "SSH key name already exists",
          })
        }
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Internal server error",
        })
      }
    }),

  import: protectedProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "POST",
          path: "/sshkey/import",
          summary: "Import an existing SSH key",
          tags: ["SSH Keys"],
        }),
      ),
    )
    .input(importSSHKeySchema)
    .output(selectSSHKeySchema)
    .mutation(async ({ ctx, input }) => {
      await assertCan({
        organizationId: ctx.organizationId,
        permission: "sshKey:create",
        userId: ctx.session.session.userId,
      })

      const name = formatSSHKeyName(input.name)

      let parsed: ParsedSSHPublicKey
      try {
        parsed = parseSSHPublicKey(input.publicKey)
      } catch (error) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message:
            error instanceof Error ? error.message : "Invalid public key",
        })
      }

      try {
        const [sshKey] = await ctx.db
          .insert(sshKeyTable)
          .values({
            comment: input.comment || parsed.comment || null,
            fingerprint: parsed.fingerprint,
            id: randomUUID(),
            name,
            organizationId: ctx.organizationId,
            publicKey: parsed.publicKeyString,
            type: parsed.type,
            userId: ctx.session.session.userId,
          })
          .returning()

        await logActivity(ctx.db, "ssh_key_imported", {
          actorId: ctx.session.session.userId,
          actorSnapshot: ctx.session.user,
          actorType: "user",
          channel: "api",
          metadata: {},
          organizationId: ctx.organizationId,
          referenceId: sshKey.id,
          referenceType: "ssh_key",
        })

        return sshKey
      } catch (error) {
        if (isUniqueConstraintError(error, "ssh_key_name_idx")) {
          throw new TRPCError({
            code: "CONFLICT",
            message: "SSH key name already exists",
          })
        }
        if (isUniqueConstraintError(error, "ssh_key_fingerprint_idx")) {
          throw new TRPCError({
            code: "CONFLICT",
            message: "SSH key already exists",
          })
        }
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Internal server error",
        })
      }
    }),

  list: protectedProcedure
    .meta(
      toTRPCMeta(
        openapi({
          method: "GET",
          path: "/sshkeys",
          summary: "List all SSH keys for the active organization",
          tags: ["SSH Keys"],
        }),
      ),
    )
    .output(z.array(sshKeyListItemSchema))
    .query(async ({ ctx }) => {
      const access = await assertCan({
        organizationId: ctx.organizationId,
        permission: "sshKey:read",
        userId: ctx.session.session.userId,
      })

      const visible = instanceFilter(access, "instance:read")
      const seesNoInstances =
        visible.kind === "some" && visible.ids.length === 0

      const [sshKeys, usage] = await Promise.all([
        ctx.db.query.sshKeyTable.findMany({
          orderBy: (sshKey, { desc }) => [desc(sshKey.createdAt)],
          where: (sshKey, { eq }) =>
            eq(sshKey.organizationId, ctx.organizationId),
        }),
        seesNoInstances
          ? []
          : ctx.db
              .select({
                hostname: instanceTable.hostname,
                id: instanceTable.id,
                sshKeyId: instanceSSHKeyTable.sshKeyId,
                status: instanceTable.status,
              })
              .from(instanceSSHKeyTable)
              .innerJoin(
                instanceTable,
                eq(instanceTable.id, instanceSSHKeyTable.instanceId),
              )
              .where(
                and(
                  eq(instanceTable.organizationId, ctx.organizationId),
                  isNull(instanceTable.deletedAt),
                  visible.kind === "some"
                    ? inArray(instanceTable.id, visible.ids)
                    : visible.exceptIds.length > 0
                      ? notInArray(instanceTable.id, visible.exceptIds)
                      : undefined,
                ),
              )
              .orderBy(asc(instanceTable.hostname)),
      ])

      return sshKeys.map((sshKey) => ({
        ...sshKey,
        instances: usage
          .filter((row) => row.sshKeyId === sshKey.id)
          .map(({ hostname, id, status }) => ({ hostname, id, status })),
      }))
    }),
})
