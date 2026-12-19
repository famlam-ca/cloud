import { TRPCError } from "@trpc/server"
import { and, desc, eq, inArray, lt, sql } from "drizzle-orm"
import { randomUUID } from "node:crypto"

import { env } from "@/env"
import { getProxmoxClient, uploadToProxmoxStorage } from "@/lib/proxmox"
import type { UserActivityActor } from "@/modules/activity/services/activity"
import { logActivity } from "@/modules/activity/services/activity"
import {
  startInstance,
  stopInstanceIfRunning,
  waitForProxmoxTask,
} from "@/modules/instances/services/instance"
import { removeDhcpLeasesByMac } from "@/modules/networking/services/network"
import { createNotification } from "@/modules/notifications/services/notification"
import { operatingSystemTable, templateBuildTable } from "@/server/db/schema"
import type { DB } from "@/server/db/utils"
import { isUniqueConstraintError } from "@/server/db/utils"

import { buildSeedImage } from "../helpers/seed-image"
import type { Checksum, ChecksumAlgorithm } from "../helpers/template-image"
import {
  checksumFileUrls,
  findChecksum,
  imageFileName,
  imageFormatFromUrl,
  importFileName,
  nextFreeVmid,
  parseChecksum,
  seedFileFor,
  suggestTemplateVmid,
} from "../helpers/template-image"
import { SEED_LABEL, prepareSeedFiles } from "../helpers/template-prepare"
import {
  addTemplateBuildJob,
  getTemplateBuildJobState,
} from "../queues/template-build-queue"
import { STARTER_TEMPLATES } from "../schemas/starter"
import type {
  StartTemplateBuildInput,
  TemplateBuild,
  TemplateBuildOptions,
  TemplateBuildStage,
} from "../schemas/template-build"
import type { ProxmoxStorage } from "./proxmox-template"
import {
  deleteStorageVolume,
  destroyProxmoxVm,
  getNodeStorages,
  getProxmoxTemplateState,
  getUsedVmids,
  waitUntilListedAsTemplate,
} from "./proxmox-template"

const [VMID_MIN, VMID_MAX] = env.NEXT_PUBLIC_PROXMOX_TEMPLATE_VMID_RANGE

const DOWNLOAD_TIMEOUT_MS = 60 * 60_000
const IMPORT_TIMEOUT_MS = 30 * 60_000
const PREPARE_TIMEOUT_MS = 15 * 60_000
const TASK_POLL_INTERVAL_MS = 3000
const CHECKSUM_FETCH_TIMEOUT_MS = 15_000
const CHECKSUM_FILE_MAX_BYTES = 4 * 1024 * 1024

const TEMPLATE_HARDWARE = {
  agent: "enabled=1",
  boot: "order=scsi0",
  // Proxmox's own default for new VMs. Without it they get kvm64, on which
  // RHEL 9 and its relatives don't boot.
  cpu: "x86-64-v2-AES",
  memory: "2048",
  // The instances' network: the VM gets an address there over DHCP while the
  // guest agent is installed. Instances get their own network card.
  net0: `virtio,bridge=vmbr0,tag=${env.OPNSENSE_CLOUD_NETWORK_VLAN_ID}`,
  ostype: "l26",
  scsihw: "virtio-scsi-pci",
  serial0: "socket",
  vga: "serial0",
} as const

const ACTIVE_STATUSES = ["queued", "running"] as const

/** How old an active build must be before a missing job counts as lost. */
const LOST_GRACE_SECONDS = 30

export const LOST =
  "The build's job was removed from the queue before it started. Start it again."

export const INTERRUPTED =
  "The build was interrupted (the worker stopped). Start it again."

type BuildRow = typeof templateBuildTable.$inferSelect

export function toTemplateBuild(row: BuildRow): TemplateBuild {
  return {
    checksumVerified: row.checksum !== null,
    createdAt: row.createdAt,
    error: row.error,
    finishedAt: row.finishedAt,
    id: row.id,
    imageUrl: row.imageUrl,
    previousVmid: row.previousVmid,
    stage: row.stage,
    startedAt: row.startedAt,
    status: row.status,
    targetVmid: row.targetVmid,
    warning: row.warning,
  }
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Unknown error"
}

function badRequest(message: string): never {
  throw new TRPCError({ code: "BAD_REQUEST", message })
}

function conflict(message: string): never {
  throw new TRPCError({ code: "CONFLICT", message })
}

function starterImageUrl(slug: string) {
  return STARTER_TEMPLATES.find((t) => t.slug === slug)?.imageUrl ?? null
}

function storagesFor(storages: ProxmoxStorage[], content: string) {
  return storages
    .filter((s) => s.content.includes(content))
    .map(({ avail, storage, total, type }) => ({ avail, storage, total, type }))
}

function pickDefault(
  available: { storage: string }[],
  preferred: string | undefined,
) {
  if (preferred && available.some((s) => s.storage === preferred)) {
    return preferred
  }
  return available.length === 1 ? (available[0]?.storage ?? null) : null
}

async function findTemplate(db: DB, id: string) {
  const template = await db.query.operatingSystemTable.findFirst({
    where: eq(operatingSystemTable.id, id),
  })
  if (!template) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Template not found" })
  }
  return template
}

async function latestBuild(db: DB, operatingSystemId: string) {
  const [row] = await db
    .select()
    .from(templateBuildTable)
    .where(eq(templateBuildTable.operatingSystemId, operatingSystemId))
    .orderBy(desc(templateBuildTable.createdAt))
    .limit(1)
  return row ?? null
}

export async function claimedVmids(db: DB) {
  const [templates, builds] = await Promise.all([
    db
      .select({ vmid: operatingSystemTable.pveVmid })
      .from(operatingSystemTable),
    db
      .select({ vmid: templateBuildTable.targetVmid })
      .from(templateBuildTable)
      .where(inArray(templateBuildTable.status, ACTIVE_STATUSES)),
  ])
  return {
    builds: builds.map((r) => r.vmid),
    catalog: templates.map((r) => r.vmid),
  }
}

/**
 * A VMID for a new template, counting up from the catalog's highest. Falls
 * back to the catalog alone when Proxmox cannot be reached.
 */
export async function suggestNewTemplateVmid(db: DB) {
  const [claimed, used] = await Promise.all([
    claimedVmids(db),
    getUsedVmids().catch(() => null),
  ])
  return {
    proxmoxChecked: used !== null,
    vmid: suggestTemplateVmid(
      claimed.catalog,
      [...claimed.builds, ...(used ?? [])],
      [VMID_MIN, VMID_MAX],
    ),
  }
}

export async function getTemplateBuildOptions(
  db: DB,
  id: string,
): Promise<TemplateBuildOptions> {
  const template = await findTemplate(db, id)
  await failLostBuilds(db, template.id)
  const [proxmox, storages, last] = await Promise.all([
    getProxmoxTemplateState(template.pveVmid),
    getNodeStorages(),
    latestBuild(db, template.id),
  ])

  let targetVmid: number | null = null
  if (proxmox === "template") {
    const [used, claimed] = await Promise.all([
      getUsedVmids(),
      claimedVmids(db),
    ])
    targetVmid = nextFreeVmid(
      [...used, ...claimed.catalog, ...claimed.builds],
      [VMID_MIN, VMID_MAX],
      template.pveVmid,
    )
  }

  const disk = storagesFor(storages, "images")
  const importable = storagesFor(storages, "import")

  return {
    defaults: {
      diskStorage: pickDefault(disk, env.PROXMOX_TEMPLATE_STORAGE),
      importStorage: pickDefault(importable, env.PROXMOX_IMPORT_STORAGE),
      targetVmid,
    },
    imageUrl:
      template.imageUrl ?? last?.imageUrl ?? starterImageUrl(template.slug),
    lastBuild: last ? toTemplateBuild(last) : null,
    proxmox: proxmox === "vm" ? "vm" : proxmox,
    storages: { disk, import: importable },
    template: {
      id: template.id,
      name: template.name,
      pveVmid: template.pveVmid,
      status: template.status,
    },
  }
}

async function assertStorages(input: StartTemplateBuildInput) {
  const storages = await getNodeStorages()
  const importStorage = storages.find((s) => s.storage === input.importStorage)
  const diskStorage = storages.find((s) => s.storage === input.diskStorage)

  if (!importStorage) {
    badRequest(`There is no enabled storage "${input.importStorage}"`)
  }
  if (!importStorage.content.includes("import")) {
    badRequest(
      `Storage "${input.importStorage}" doesn't allow the Import content type. Enable it under Datacenter → Storage, or pick another storage.`,
    )
  }
  if (!diskStorage) {
    badRequest(`There is no enabled storage "${input.diskStorage}"`)
  }
  if (!diskStorage.content.includes("images")) {
    badRequest(
      `Storage "${input.diskStorage}" doesn't hold disk images. Pick another storage.`,
    )
  }
}

/**
 * Checks a build request against the catalog and Proxmox, records it and
 * queues it. A template missing from Proxmox is built at its own VMID; one
 * that exists is rebuilt at `targetVmid` and the catalog switched over once
 * the new template is ready.
 */
export async function startTemplateBuild(
  db: DB,
  input: StartTemplateBuildInput,
  actor: UserActivityActor,
): Promise<{ id: string }> {
  const template = await findTemplate(db, input.id)
  const state = await getProxmoxTemplateState(template.pveVmid)

  if (state === "vm") {
    badRequest(
      `VMID ${template.pveVmid} is a VM in Proxmox, not a template. Free it or point the template at another VMID first.`,
    )
  }

  let targetVmid = template.pveVmid
  let previousVmid: number | null = null

  if (state === "template") {
    if (input.targetVmid === null) {
      badRequest("Pick a VMID for the rebuilt template")
    }
    if (input.targetVmid === template.pveVmid) {
      badRequest(
        "A rebuild needs a different VMID; the current template stays in place until the new one is ready",
      )
    }
    targetVmid = input.targetVmid
    previousVmid = template.pveVmid

    const [owner] = await db
      .select({ name: operatingSystemTable.name })
      .from(operatingSystemTable)
      .where(eq(operatingSystemTable.pveVmid, targetVmid))
    if (owner) conflict(`VMID ${targetVmid} belongs to ${owner.name}`)
    if ((await getProxmoxTemplateState(targetVmid)) !== "missing") {
      conflict(`VMID ${targetVmid} is already in use in Proxmox`)
    }
  }

  await assertStorages(input)
  await failLostBuilds(db, template.id)

  const checksum = input.checksum ? parseChecksum(input.checksum) : null
  const id = randomUUID()

  await db
    .insert(templateBuildTable)
    .values({
      activate: input.activate,
      checksum: checksum?.value ?? null,
      checksumAlgorithm: checksum?.algorithm ?? null,
      deletePrevious: input.deletePrevious,
      diskStorage: input.diskStorage,
      id,
      imageUrl: input.imageUrl,
      importStorage: input.importStorage,
      operatingSystemId: template.id,
      previousVmid,
      startedBy: actor.actorId,
      targetVmid,
    })
    .catch((error: unknown) => {
      if (isUniqueConstraintError(error, "template_build_active_os_uniq")) {
        conflict(`${template.name} is already being built`)
      }
      if (isUniqueConstraintError(error, "template_build_active_vmid_uniq")) {
        conflict(`Another build is already using VMID ${targetVmid}`)
      }
      throw error
    })

  await db
    .update(operatingSystemTable)
    .set({ imageUrl: input.imageUrl })
    .where(eq(operatingSystemTable.id, template.id))

  await logActivity(db, "template_build_started", {
    ...actor,
    metadata: { name: template.name, vmid: targetVmid },
    referenceId: template.id,
    referenceType: "platform",
  })

  try {
    await addTemplateBuildJob({ buildId: id })
  } catch (error) {
    await db
      .update(templateBuildTable)
      .set({
        error: `Couldn't queue the build: ${errorMessage(error)}`,
        finishedAt: new Date(),
        status: "failed",
      })
      .where(eq(templateBuildTable.id, id))
    throw error
  }

  return { id }
}

/**
 * Fails queued or running builds whose BullMQ job is gone or already
 * finished (removed from the queue by hand, Redis flushed, ...). Otherwise
 * they would show as queued forever and block new builds and deletes of
 * their template. Builds younger than `LOST_GRACE_SECONDS` are skipped: their
 * job may not have been added yet. If the queue can't be read, nothing is
 * failed.
 */
export async function failLostBuilds(db: DB, operatingSystemId?: string) {
  const active = await db
    .select({ id: templateBuildTable.id, status: templateBuildTable.status })
    .from(templateBuildTable)
    .where(
      and(
        inArray(templateBuildTable.status, ACTIVE_STATUSES),
        lt(
          templateBuildTable.createdAt,
          sql`now() - make_interval(secs => ${LOST_GRACE_SECONDS})`,
        ),
        operatingSystemId
          ? eq(templateBuildTable.operatingSystemId, operatingSystemId)
          : undefined,
      ),
    )

  for (const build of active) {
    let state: string | null
    try {
      state = await getTemplateBuildJobState(build.id)
    } catch {
      continue
    }
    if (state === null || ["completed", "failed", "unknown"].includes(state)) {
      await failTemplateBuild(
        db,
        build.id,
        build.status === "queued" ? LOST : INTERRUPTED,
      )
    }
  }
}

/**
 * Looks for the image's hash in the checksum lists its distribution
 * publishes next to it. Null if none lists it; the build then relies
 * on HTTPS alone.
 */
export async function fetchPublishedChecksum(
  imageUrl: string,
): Promise<Checksum | null> {
  const fileName = imageFileName(imageUrl)
  for (const url of checksumFileUrls(imageUrl)) {
    try {
      const response = await fetch(url, {
        redirect: "follow",
        signal: AbortSignal.timeout(CHECKSUM_FETCH_TIMEOUT_MS),
      })
      if (!response.ok) continue
      const length = Number(response.headers.get("content-length") ?? 0)
      if (length > CHECKSUM_FILE_MAX_BYTES) continue
      const text = await response.text()
      if (text.length > CHECKSUM_FILE_MAX_BYTES) continue
      const checksum = findChecksum(text, fileName)
      if (checksum) return checksum
    } catch {
      // Unreachable or not there.
    }
  }
  return null
}

async function setStage(
  db: DB,
  id: string,
  stage: TemplateBuildStage,
  values: Partial<BuildRow> = {},
) {
  await db
    .update(templateBuildTable)
    .set({ ...values, stage })
    .where(eq(templateBuildTable.id, id))
}

async function notifyStarter(
  db: DB,
  build: BuildRow,
  name: string,
  outcome: { error: string } | { warning: string | null },
) {
  if (!build.startedBy) return
  const failed = "error" in outcome
  await createNotification(db, "template_build", {
    body: failed ? outcome.error : outcome.warning,
    href: "/admin/templates",
    metadata: { buildId: build.id, operatingSystemId: build.operatingSystemId },
    severity: failed || outcome.warning ? "warning" : "info",
    title: failed
      ? `Building ${name} failed`
      : `${name} is ready at VMID ${build.targetVmid}`,
    userId: build.startedBy,
  })
}

/**
 * Boots the new VM once to install the guest agent (see `prepareSeedFiles`)
 * and waits until it has turned itself off, which it only does on success.
 */
async function prepareTemplateVm(vmid: number) {
  const proxmox = getProxmoxClient()
  await startInstance(proxmox, vmid)

  const deadline = Date.now() + PREPARE_TIMEOUT_MS
  while (Date.now() < deadline) {
    const { status } = await proxmox.nodes
      .$(env.PROXMOX_NODE)
      .qemu.$(vmid)
      .status.current.$get()
    if (status === "stopped") return
    await new Promise((resolve) => setTimeout(resolve, TASK_POLL_INTERVAL_MS))
  }
  throw new Error(
    `The guest agent wasn't installed within ${PREPARE_TIMEOUT_MS / 60_000} minutes. The VM needs an address over DHCP and internet access on VLAN ${env.OPNSENSE_CLOUD_NETWORK_VLAN_ID}, and the image has to support cloud-init.`,
  )
}

/**
 * Gives back the address the VM got over DHCP while it was being prepared.
 * Call it once the VM is off, or it asks for a new one. Never fails the build:
 * a lease left behind expires by itself.
 */
async function releaseBuildLeases(vmid: number) {
  try {
    const config = await getProxmoxClient()
      .nodes.$(env.PROXMOX_NODE)
      .qemu.$(vmid)
      .config.$get()
    const mac = /(?:[0-9a-f]{2}:){5}[0-9a-f]{2}/i.exec(config.net0 ?? "")?.[0]
    if (mac) await removeDhcpLeasesByMac(mac)
  } catch (error) {
    console.warn(
      `Couldn't release the DHCP lease of template VM ${vmid}: ${errorMessage(error)}`,
    )
  }
}

/**
 * Builds the template: download the image to the import storage, create a
 * VM that imports it as its disk, boot it once to install the guest agent,
 * convert it to a template, then point the catalog at it and clean up. Runs in
 * the template-build worker.
 */
export async function runTemplateBuild(db: DB, buildId: string) {
  const build = await db.query.templateBuildTable.findFirst({
    where: eq(templateBuildTable.id, buildId),
  })
  if (!build) throw new Error(`Template build ${buildId} not found`)
  if (build.status === "running") {
    // A previous run died midway: what it left in Proxmox cannot be trusted,
    // so clean up instead of carrying on.
    await failTemplateBuild(db, build.id, INTERRUPTED)
    return
  }
  // Already finished or failed while queued
  if (build.status !== "queued") return

  const template = await findTemplate(db, build.operatingSystemId)
  const proxmox = getProxmoxClient()
  const node = proxmox.nodes.$(env.PROXMOX_NODE)
  const vmid = build.targetVmid

  try {
    await setStage(db, build.id, "verifying", {
      startedAt: new Date(),
      status: "running",
    })

    if ((await getProxmoxTemplateState(vmid)) !== "missing") {
      throw new Error(`VMID ${vmid} is already in use in Proxmox`)
    }

    const format = imageFormatFromUrl(build.imageUrl)
    if (!format) throw new Error("The image URL has no known disk format")

    let checksum: Checksum | null = build.checksum
      ? {
          algorithm: build.checksumAlgorithm as ChecksumAlgorithm,
          value: build.checksum,
        }
      : null
    checksum ??= await fetchPublishedChecksum(build.imageUrl)

    const fileName = importFileName(template.slug, build.id, format)
    const volume = `${build.importStorage}:import/${fileName}`

    await setStage(db, build.id, "downloading", {
      checksum: checksum?.value ?? null,
      checksumAlgorithm: checksum?.algorithm ?? null,
      importVolume: volume,
    })
    const download = await node.storage
      .$(build.importStorage)
      ["download-url"].$post({
        ...(checksum
          ? {
              checksum: checksum.value,
              "checksum-algorithm": checksum.algorithm,
            }
          : {}),
        content: "import" as "iso",
        filename: fileName,
        url: build.imageUrl,
      })
    await waitForProxmoxTask(proxmox, download, {
      pollIntervalMs: TASK_POLL_INTERVAL_MS,
      timeoutMs: DOWNLOAD_TIMEOUT_MS,
    })

    await setStage(db, build.id, "creating")
    const upload = await uploadToProxmoxStorage({
      content: "import",
      data: buildSeedImage(
        SEED_LABEL,
        prepareSeedFiles(`hhn-cloud-template-${build.id}`),
      ),
      filename: seedFileFor(fileName),
      storage: build.importStorage,
    })
    await waitForProxmoxTask(proxmox, upload)
    const create = await node.qemu.$post({
      ...TEMPLATE_HARDWARE,
      description: `Built by HHN Cloud from ${build.imageUrl}`,
      name: template.slug,
      pool: env.PROXMOX_POOL,
      scsi0: `${build.diskStorage}:0,import-from=${volume}`,
      scsi1: `${build.diskStorage}:0,import-from=${seedFileFor(volume)}`,
      vmid,
    })
    await setStage(db, build.id, "creating", { vmCreatedAt: new Date() })
    await waitForProxmoxTask(proxmox, create, {
      pollIntervalMs: TASK_POLL_INTERVAL_MS,
      timeoutMs: IMPORT_TIMEOUT_MS,
    })

    await setStage(db, build.id, "installing")
    await prepareTemplateVm(vmid)
    await releaseBuildLeases(vmid)

    await setStage(db, build.id, "converting")
    // Swap the seed disk for the drive Proxmox writes each instance's own
    // cloud-init settings to. `force` deletes the disk with it.
    await waitForProxmoxTask(
      proxmox,
      await node.qemu.$(vmid).config.$post({
        delete: "scsi1",
        force: true,
        ide2: `${build.diskStorage}:cloudinit`,
      }),
    )
    await waitForProxmoxTask(proxmox, await node.qemu.$(vmid).template.$post())
    if ((await getProxmoxTemplateState(vmid)) !== "template") {
      throw new Error(`VM ${vmid} did not become a template`)
    }
    await waitUntilListedAsTemplate(vmid)

    await setStage(db, build.id, "switching")
    const current = await findTemplate(db, template.id)
    await db
      .update(operatingSystemTable)
      .set({
        imageUrl: build.imageUrl,
        pveVmid: vmid,
        ...(build.activate && current.status === "inactive"
          ? { status: "active" as const }
          : {}),
      })
      .where(eq(operatingSystemTable.id, template.id))

    await setStage(db, build.id, "cleaning")
    const warnings = await cleanUpAfterBuild(build, volume)
    const warning = warnings.length > 0 ? warnings.join(" ") : null

    await db
      .update(templateBuildTable)
      .set({ finishedAt: new Date(), status: "succeeded", warning })
      .where(eq(templateBuildTable.id, build.id))

    await logActivity(db, "template_built", {
      actorType: "system",
      channel: "worker",
      metadata: { name: template.name, vmid },
      referenceId: template.id,
      referenceType: "platform",
    })
    await notifyStarter(db, build, template.name, { warning })
  } catch (error) {
    await failTemplateBuild(db, build.id, errorMessage(error))
    throw error
  }
}

/** Removes the downloaded image and the seed disk uploaded next to it. */
async function deleteImportedFiles(volume: string) {
  const problems: string[] = []
  for (const [what, file] of [
    ["downloaded image", volume],
    ["seed disk", seedFileFor(volume)],
  ] as const) {
    try {
      await deleteStorageVolume(file)
    } catch (error) {
      problems.push(
        `The ${what} ${file} couldn't be removed: ${errorMessage(error)}.`,
      )
    }
  }
  return problems
}

async function cleanUpAfterBuild(build: BuildRow, volume: string) {
  const warnings = await deleteImportedFiles(volume)

  if (build.previousVmid !== null && build.deletePrevious) {
    try {
      const state = await getProxmoxTemplateState(build.previousVmid)
      if (state === "template") await destroyProxmoxVm(build.previousVmid)
      if (state === "vm") {
        warnings.push(
          `VMID ${build.previousVmid} is no longer a template, so it was left alone.`,
        )
      }
    } catch (error) {
      warnings.push(
        `The previous template (VMID ${build.previousVmid}) couldn't be removed: ${errorMessage(error)}.`,
      )
    }
  }

  return warnings
}

/**
 * Marks a build failed and removes what it left behind in Proxmox: the
 * downloaded image, and the VM it created unless it already got to switching
 * the catalog over. Safe to call more than once.
 */
export async function failTemplateBuild(
  db: DB,
  buildId: string,
  error: string,
) {
  const [build] = await db
    .update(templateBuildTable)
    .set({ error, finishedAt: new Date(), status: "failed" })
    .where(
      and(
        eq(templateBuildTable.id, buildId),
        inArray(templateBuildTable.status, ACTIVE_STATUSES),
      ),
    )
    .returning()
  if (!build) return

  const problems: string[] = []

  // The VMID was free when the build started. Once the build got past
  // converting, the catalog has been/is being switched over to it, so it stays.
  const unfinished =
    build.stage === "creating" ||
    build.stage === "installing" ||
    build.stage === "converting"
  if (build.vmCreatedAt && unfinished) {
    try {
      await stopInstanceIfRunning(getProxmoxClient(), build.targetVmid)
      await releaseBuildLeases(build.targetVmid)
      await destroyProxmoxVm(build.targetVmid)
    } catch (cleanupError) {
      problems.push(
        `VM ${build.targetVmid} couldn't be removed: ${errorMessage(cleanupError)}.`,
      )
    }
  }

  if (build.importVolume) {
    problems.push(...(await deleteImportedFiles(build.importVolume)))
  }

  if (problems.length > 0) {
    await db
      .update(templateBuildTable)
      .set({ warning: problems.join(" ") })
      .where(eq(templateBuildTable.id, build.id))
  }

  const [template] = await db
    .select({ name: operatingSystemTable.name })
    .from(operatingSystemTable)
    .where(eq(operatingSystemTable.id, build.operatingSystemId))
  const name = template?.name ?? "template"

  await logActivity(db, "template_build_failed", {
    actorType: "system",
    channel: "worker",
    metadata: { error, name, vmid: build.targetVmid },
    referenceId: build.operatingSystemId,
    referenceType: "platform",
  })
  await notifyStarter(db, build, name, {
    error: [error, ...problems].join(" "),
  })
}

export async function latestBuilds(db: DB) {
  const rows = await db
    .selectDistinctOn([templateBuildTable.operatingSystemId])
    .from(templateBuildTable)
    .orderBy(
      templateBuildTable.operatingSystemId,
      desc(templateBuildTable.createdAt),
    )
  return new Map(rows.map((row) => [row.operatingSystemId, row]))
}

export async function hasActiveBuild(db: DB, operatingSystemId: string) {
  await failLostBuilds(db, operatingSystemId)
  const count = await db.$count(
    templateBuildTable,
    and(
      eq(templateBuildTable.operatingSystemId, operatingSystemId),
      inArray(templateBuildTable.status, ACTIVE_STATUSES),
    ),
  )
  return count > 0
}
