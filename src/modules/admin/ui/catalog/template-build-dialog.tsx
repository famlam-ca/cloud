"use client"

import { IconAlertTriangle, IconInfoCircle } from "@tabler/icons-react"
import * as React from "react"

import { SearchableSelect } from "@/components/searchable-select"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import { Switch } from "@/components/ui/switch"
import { env } from "@/env"
import { api } from "@/lib/api/client"

import { formatBytes } from "../../helpers/format"
import type {
  StartTemplateBuildInput,
  TemplateBuildOptions,
} from "../../schemas/template-build"
import {
  isActiveBuild,
  startTemplateBuildInputSchema,
} from "../../schemas/template-build"
import { FormDialog, toInt } from "../shared/form-dialog"

const [VMID_MIN, VMID_MAX] = env.NEXT_PUBLIC_PROXMOX_TEMPLATE_VMID_RANGE

type Values = Omit<StartTemplateBuildInput, "checksum" | "id"> & {
  checksum: string
}

type Storage = TemplateBuildOptions["storages"]["disk"][number]

function initialValues(options: TemplateBuildOptions): Values {
  return {
    activate: true,
    checksum: "",
    deletePrevious: true,
    diskStorage: options.defaults.diskStorage ?? "",
    imageUrl: options.imageUrl ?? "",
    importStorage: options.defaults.importStorage ?? "",
    targetVmid: options.defaults.targetVmid,
  }
}

function storageItems(storages: Storage[]) {
  return storages.map((s) => ({
    ...s,
    keywords: [s.type],
    label: s.storage,
    value: s.storage,
  }))
}

function renderStorage(item: ReturnType<typeof storageItems>[number]) {
  return (
    <span className="flex min-w-0 items-center justify-between gap-3">
      <span className="truncate">{item.storage}</span>
      <span className="shrink-0 text-xs text-muted-foreground">
        {item.type}
        {item.avail === null ? null : ` · ${formatBytes(item.avail)} free`}
      </span>
    </span>
  )
}

export function TemplateBuildDialog({
  onOpenChange,
  onStarted,
  open,
  templateId,
}: {
  onOpenChange: (open: boolean) => void
  onStarted?: (templateId: string) => void
  open: boolean
  templateId: string | null
}) {
  const utils = api.useUtils()
  const query = api.admin.template.build.options.useQuery(
    { id: templateId ?? "" },
    { enabled: open && !!templateId, retry: false, staleTime: 0 },
  )
  const start = api.admin.template.build.start.useMutation({
    async onSuccess() {
      if (templateId) onStarted?.(templateId)
      onOpenChange(false)
      await Promise.all([
        utils.admin.template.list.invalidate(),
        utils.admin.template.build.options.invalidate(),
      ])
    },
  })

  const options = query.data
  const [values, setValues] = React.useState<Values | null>(null)
  // Fill the form from fresh options each time the dialog opens.
  if (!open && values) setValues(null)
  if (open && options && !values && !query.isFetching) {
    setValues(initialValues(options))
  }

  function set<K extends keyof Values>(key: K, value: Values[K]) {
    setValues((prev) => (prev ? { ...prev, [key]: value } : prev))
  }

  const rebuild = options?.proxmox === "template"
  const building = !!options?.lastBuild && isActiveBuild(options.lastBuild)
  const parsed =
    values && templateId
      ? startTemplateBuildInputSchema.safeParse({
          ...values,
          checksum: values.checksum.trim() || null,
          id: templateId,
          targetVmid: rebuild ? values.targetVmid : null,
        })
      : null
  const issues = new Map(
    parsed?.error?.issues.map((issue) => [
      String(issue.path[0]),
      issue.message,
    ]) ?? [],
  )
  const canSubmit =
    !!parsed?.success &&
    options?.proxmox !== "vm" &&
    !building &&
    (!rebuild || values?.targetVmid !== null)

  return (
    <FormDialog
      canSubmit={canSubmit}
      description={
        rebuild
          ? "Builds a fresh template from the image at a new VMID, with the QEMU guest agent installed, then switches this template over to it. Instances already deployed are full clones and are not affected."
          : "Proxmox downloads the cloud image, imports it as the disk of a new VM, boots it once to install the QEMU guest agent and turns it into a template."
      }
      error={start.error?.message}
      onOpenChange={(next) => {
        if (!next) start.reset()
        onOpenChange(next)
      }}
      onSubmit={() => parsed?.success && start.mutate(parsed.data)}
      open={open}
      pending={start.isPending}
      submitLabel={
        start.isPending
          ? "Starting…"
          : rebuild
            ? "Start rebuild"
            : "Start build"
      }
      title={
        options
          ? `${rebuild ? "Rebuild" : "Build"} ${options.template.name}`
          : "Build template"
      }
    >
      {query.error ? null : !values ? (
        <div className="flex flex-col gap-4">
          <Skeleton className="h-16" />
          <Skeleton className="h-10" />
          <Skeleton className="h-10" />
        </div>
      ) : null}
      {query.error ? (
        <Alert variant="destructive">
          <IconAlertTriangle />
          <AlertTitle>Couldn&apos;t check Proxmox</AlertTitle>
          <AlertDescription className="flex flex-col items-start gap-2">
            {query.error.message}
            <Button
              disabled={query.isFetching}
              onClick={() => void query.refetch()}
              size="xs"
              type="button"
              variant="outline"
            >
              {query.isFetching ? <Spinner /> : null}
              {query.isFetching ? "Retrying…" : "Try again"}
            </Button>
          </AlertDescription>
        </Alert>
      ) : options && values ? (
        <BuildFields
          building={building}
          issues={issues}
          options={options}
          rebuild={rebuild}
          set={set}
          values={values}
        />
      ) : null}
    </FormDialog>
  )
}

function BuildFields({
  building,
  issues,
  options,
  rebuild,
  set,
  values,
}: {
  building: boolean
  issues: Map<string, string>
  options: TemplateBuildOptions
  rebuild: boolean
  set: <K extends keyof Values>(key: K, value: Values[K]) => void
  values: Values
}) {
  const id = React.useId()
  const lastBuild = options.lastBuild
  const importItems = storageItems(options.storages.import)
  const diskItems = storageItems(options.storages.disk)

  if (options.proxmox === "vm") {
    return (
      <Alert variant="destructive">
        <IconAlertTriangle />
        <AlertTitle>
          VMID {options.template.pveVmid} is not a template
        </AlertTitle>
        <AlertDescription>
          A regular VM sits at this VMID in Proxmox. Point the template at a
          free VMID first, then build it there.
        </AlertDescription>
      </Alert>
    )
  }

  return (
    <>
      {building ? (
        <Alert>
          <IconInfoCircle />
          <AlertTitle>Already building</AlertTitle>
          <AlertDescription>
            A build of this template is running. Its progress shows in the
            templates list.
          </AlertDescription>
        </Alert>
      ) : lastBuild?.status === "failed" ? (
        <Alert variant="destructive">
          <IconAlertTriangle />
          <AlertTitle>The last build failed</AlertTitle>
          <AlertDescription className="wrap-break-word">
            {lastBuild.error}
            {lastBuild.warning ? ` ${lastBuild.warning}` : null}
          </AlertDescription>
        </Alert>
      ) : null}

      <Field data-invalid={!!values.imageUrl && issues.has("imageUrl")}>
        <FieldLabel htmlFor={`${id}-url`}>Cloud image URL</FieldLabel>
        <Input
          className="font-mono"
          id={`${id}-url`}
          inputMode="url"
          onChange={(e) => set("imageUrl", e.target.value)}
          placeholder="https://cloud-images.ubuntu.com/…/server-cloudimg-amd64.img"
          value={values.imageUrl}
        />
        {values.imageUrl && issues.has("imageUrl") ? (
          <FieldError>{issues.get("imageUrl")}</FieldError>
        ) : (
          <FieldDescription>
            A .qcow2, .img, .raw or .vmdk image. Proxmox downloads it itself.
          </FieldDescription>
        )}
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field>
          <FieldLabel htmlFor={`${id}-import`}>Download to</FieldLabel>
          <SearchableSelect
            emptyMessage="No matching storages."
            id={`${id}-import`}
            items={importItems}
            onValueChange={(value) => set("importStorage", value)}
            placeholder="Pick a storage"
            renderItem={renderStorage}
            renderValue={renderStorage}
            searchPlaceholder="Search storages…"
            value={values.importStorage || null}
          />
          {importItems.length === 0 ? (
            <FieldError>
              No storage allows the Import content type. Enable it on one (e.g.
              local) under Datacenter → Storage.
            </FieldError>
          ) : (
            <FieldDescription>
              Holds the image while it is imported, then it is removed.
            </FieldDescription>
          )}
        </Field>
        <Field>
          <FieldLabel htmlFor={`${id}-disk`}>Template disk on</FieldLabel>
          <SearchableSelect
            emptyMessage="No matching storages."
            id={`${id}-disk`}
            items={diskItems}
            onValueChange={(value) => set("diskStorage", value)}
            placeholder="Pick a storage"
            renderItem={renderStorage}
            renderValue={renderStorage}
            searchPlaceholder="Search storages…"
            value={values.diskStorage || null}
          />
          <FieldDescription>
            New instances are cloned onto this storage too.
          </FieldDescription>
        </Field>
      </div>

      {rebuild ? (
        <>
          <Field data-invalid={issues.has("targetVmid")}>
            <FieldLabel htmlFor={`${id}-vmid`}>New VMID</FieldLabel>
            <Input
              id={`${id}-vmid`}
              max={VMID_MAX}
              min={VMID_MIN}
              onChange={(e) =>
                set(
                  "targetVmid",
                  e.target.value === "" ? null : toInt(e.target.value),
                )
              }
              type="number"
              value={values.targetVmid ?? ""}
            />
            {issues.has("targetVmid") ? (
              <FieldError>{issues.get("targetVmid")}</FieldError>
            ) : (
              <FieldDescription>
                The template moves from VMID {options.template.pveVmid} to this
                one once the build succeeds.
              </FieldDescription>
            )}
          </Field>
          <Field orientation="horizontal">
            <FieldContent>
              <FieldLabel htmlFor={`${id}-delete`}>
                Delete the old template
              </FieldLabel>
              <FieldDescription>
                Destroys VMID {options.template.pveVmid} in Proxmox after the
                switch.
              </FieldDescription>
            </FieldContent>
            <Switch
              checked={values.deletePrevious}
              id={`${id}-delete`}
              onCheckedChange={(checked) => set("deletePrevious", checked)}
            />
          </Field>
        </>
      ) : null}

      {options.template.status === "inactive" ? (
        <Field orientation="horizontal">
          <FieldContent>
            <FieldLabel htmlFor={`${id}-activate`}>
              Activate when built
            </FieldLabel>
            <FieldDescription>
              Members can deploy it as soon as the build succeeds.
            </FieldDescription>
          </FieldContent>
          <Switch
            checked={values.activate}
            id={`${id}-activate`}
            onCheckedChange={(checked) => set("activate", checked)}
          />
        </Field>
      ) : null}

      <Field data-invalid={!!values.checksum && issues.has("checksum")}>
        <FieldLabel htmlFor={`${id}-checksum`}>Checksum (optional)</FieldLabel>
        <Input
          className="font-mono"
          id={`${id}-checksum`}
          onChange={(e) => set("checksum", e.target.value)}
          placeholder="sha256:…"
          value={values.checksum}
        />
        {values.checksum && issues.has("checksum") ? (
          <FieldError>{issues.get("checksum")}</FieldError>
        ) : (
          <FieldDescription>
            Leave empty to look it up in the SHA512SUMS, SHA256SUMS or CHECKSUM
            file next to the image.
          </FieldDescription>
        )}
      </Field>
    </>
  )
}
