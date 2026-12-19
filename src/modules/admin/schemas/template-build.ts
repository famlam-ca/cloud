import * as z from "zod"

import { env } from "@/env"
import {
  templateBuildStageEnum,
  templateBuildStatusEnum,
} from "@/server/db/schema"

import { imageFormatFromUrl, parseChecksum } from "../helpers/template-image"
import { proxmoxTemplateStateSchema } from "./starter"

const [VMID_MIN, VMID_MAX] = env.NEXT_PUBLIC_PROXMOX_TEMPLATE_VMID_RANGE

export const templateBuildStageSchema = z.enum(
  templateBuildStageEnum.enumValues,
)
export type TemplateBuildStage = z.infer<typeof templateBuildStageSchema>

export const templateBuildStatusSchema = z.enum(
  templateBuildStatusEnum.enumValues,
)
export type TemplateBuildStatus = z.infer<typeof templateBuildStatusSchema>

export const TEMPLATE_BUILD_STAGE_LABELS: Record<TemplateBuildStage, string> = {
  cleaning: "Cleaning up…",
  converting: "Converting to template…",
  creating: "Importing disk…",
  downloading: "Downloading image…",
  installing: "Installing guest agent…",
  switching: "Switching over…",
  verifying: "Looking up checksum…",
}

export const imageUrlSchema = z
  .url({ message: "Enter a URL", protocol: /^https?$/ })
  .trim()
  .max(2048)
  .refine((url) => imageFormatFromUrl(url) !== null, {
    message: "Use a .qcow2, .img, .raw or .vmdk image",
  })

export const storageIdSchema = z
  .string()
  .trim()
  .min(1, "Pick a storage")
  .max(100)
  .regex(/^[a-z][a-z0-9._-]*[a-z0-9]$/i, "Not a Proxmox storage ID")

export const startTemplateBuildInputSchema = z.object({
  activate: z.boolean(),
  checksum: z
    .string()
    .trim()
    .max(200)
    .nullable()
    .refine((value) => !value || parseChecksum(value) !== null, {
      message: "A SHA-224/256/384/512 hex digest, e.g. sha256:3f5a…",
    }),
  deletePrevious: z.boolean(),
  diskStorage: storageIdSchema,
  id: z.string().min(1),
  imageUrl: imageUrlSchema,
  importStorage: storageIdSchema,
  targetVmid: z
    .int("Enter a VMID")
    .min(VMID_MIN, `Between ${VMID_MIN} and ${VMID_MAX}`)
    .max(VMID_MAX, `Between ${VMID_MIN} and ${VMID_MAX}`)
    .nullable(),
})

export type StartTemplateBuildInput = z.infer<
  typeof startTemplateBuildInputSchema
>

export const templateBuildSchema = z.object({
  checksumVerified: z.boolean(),
  createdAt: z.date(),
  error: z.string().nullable(),
  finishedAt: z.date().nullable(),
  id: z.string(),
  imageUrl: z.string(),
  previousVmid: z.number().nullable(),
  stage: templateBuildStageSchema.nullable(),
  startedAt: z.date().nullable(),
  status: templateBuildStatusSchema,
  targetVmid: z.number(),
  warning: z.string().nullable(),
})

export type TemplateBuild = z.infer<typeof templateBuildSchema>

export const proxmoxStorageSchema = z.object({
  avail: z.number().nullable(),
  storage: z.string(),
  total: z.number().nullable(),
  type: z.string(),
})

export const templateBuildOptionsSchema = z.object({
  defaults: z.object({
    diskStorage: z.string().nullable(),
    importStorage: z.string().nullable(),
    targetVmid: z.number().nullable(),
  }),
  imageUrl: z.string().nullable(),
  lastBuild: templateBuildSchema.nullable(),
  proxmox: proxmoxTemplateStateSchema.exclude(["unknown"]),
  storages: z.object({
    disk: z.array(proxmoxStorageSchema),
    import: z.array(proxmoxStorageSchema),
  }),
  template: z.object({
    id: z.string(),
    name: z.string(),
    pveVmid: z.number(),
    status: z.string(),
  }),
})

export type TemplateBuildOptions = z.infer<typeof templateBuildOptionsSchema>

export function isActiveBuild(build: { status: TemplateBuildStatus }) {
  return build.status === "queued" || build.status === "running"
}
