"use client"

import * as React from "react"

import { SearchableSelect } from "@/components/searchable-select"
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { env } from "@/env"
import { api } from "@/lib/api/client"
import { slugify } from "@/lib/slugify"
import { getFamilyIcon } from "@/modules/catalog/ui/catalog-icon"

import { FormDialog, toInt, useChanged } from "../shared/form-dialog"

const STATUS_ITEMS = [
  { label: "Active", value: "active" },
  { label: "Inactive", value: "inactive" },
  { label: "Deprecated", value: "deprecated" },
] as const

export type TemplateValues = {
  cloudInitEnabled: boolean
  name: string
  pveVmid: number
  releaseId: string
  slug: string
  status: "active" | "inactive" | "deprecated"
}

const [VMID_MIN, VMID_MAX] = env.NEXT_PUBLIC_PROXMOX_TEMPLATE_VMID_RANGE

export function TemplateFormDialog({
  defaults,
  onOpenChange,
  open,
  template,
}: {
  defaults?: Partial<TemplateValues>
  onOpenChange: (open: boolean) => void
  open: boolean
  template?: TemplateValues & { id: string }
}) {
  const id = React.useId()
  const utils = api.useUtils()
  const { data: releases = [] } = api.admin.template.release.list.useQuery(
    undefined,
    { enabled: open },
  )

  const initial = React.useCallback(
    (): TemplateValues =>
      template
        ? {
            cloudInitEnabled: template.cloudInitEnabled,
            name: template.name,
            pveVmid: template.pveVmid,
            releaseId: template.releaseId,
            slug: template.slug,
            status: template.status,
          }
        : {
            cloudInitEnabled: true,
            name: "",
            pveVmid: VMID_MIN,
            releaseId: "",
            slug: "",
            status: "inactive",
            ...defaults,
          },
    [defaults, template],
  )

  const [values, setValues] = React.useState<TemplateValues>(initial)
  const [slugTouched, setSlugTouched] = React.useState(!!template)

  if (useChanged(open) && open) {
    setValues(initial())
    setSlugTouched(!!template)
  }

  const set = <K extends keyof TemplateValues>(
    key: K,
    value: TemplateValues[K],
  ) => setValues((prev) => ({ ...prev, [key]: value }))

  async function onSuccess() {
    onOpenChange(false)
    await Promise.all([
      utils.admin.template.invalidate(),
      utils.operatingSystem.invalidate(),
      utils.admin.overview.invalidate(),
    ])
  }

  const create = api.admin.template.create.useMutation({ onSuccess })
  const update = api.admin.template.update.useMutation({ onSuccess })
  const mutation = template ? update : create

  const releaseItems = releases.map((r) => ({
    family: r.family,
    keywords: [r.family.slug, r.codename ?? ""],
    label: `${r.family.name} ${r.version}${r.codename ? ` (${r.codename})` : ""}`,
    value: r.id,
  }))
  function renderRelease(item: (typeof releaseItems)[number]) {
    const Icon = getFamilyIcon(item.family)
    return (
      <span className="flex min-w-0 items-center gap-2">
        <Icon aria-hidden className="size-4" />
        <span className="truncate">{item.label}</span>
      </span>
    )
  }

  const valid =
    values.name.trim() !== "" &&
    /^[a-z0-9]+([.-][a-z0-9]+)*$/.test(values.slug) &&
    values.pveVmid >= VMID_MIN &&
    values.pveVmid <= VMID_MAX &&
    values.releaseId !== ""

  return (
    <FormDialog
      canSubmit={valid}
      description="Points at a Proxmox template members can clone. The VMID is checked against Proxmox when you save."
      error={mutation.error?.message}
      onOpenChange={(next) => {
        if (!next) mutation.reset()
        onOpenChange(next)
      }}
      onSubmit={() =>
        template
          ? update.mutate({ id: template.id, ...values })
          : create.mutate(values)
      }
      open={open}
      pending={create.isPending || update.isPending}
      submitLabel={template ? "Save template" : "Register template"}
      title={template ? `Edit ${template.name}` : "Register template"}
    >
      <div className="grid grid-cols-2 gap-4">
        <Field>
          <FieldLabel htmlFor={`${id}-name`}>Name</FieldLabel>
          <Input
            id={`${id}-name`}
            onChange={(e) => {
              set("name", e.target.value)
              if (!slugTouched) set("slug", slugify(e.target.value))
            }}
            placeholder="Ubuntu 26.04 LTS"
            value={values.name}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor={`${id}-slug`}>Slug</FieldLabel>
          <Input
            className="font-mono"
            id={`${id}-slug`}
            onChange={(e) => {
              setSlugTouched(true)
              set("slug", e.target.value)
            }}
            placeholder="ubuntu-26.04-lts"
            value={values.slug}
          />
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-4">
        <Field>
          <FieldLabel htmlFor={`${id}-vmid`}>Template VMID</FieldLabel>
          <Input
            id={`${id}-vmid`}
            max={VMID_MAX}
            min={VMID_MIN}
            onChange={(e) => set("pveVmid", toInt(e.target.value))}
            type="number"
            value={values.pveVmid}
          />
          <FieldDescription>
            {VMID_MIN}–{VMID_MAX}
          </FieldDescription>
        </Field>
        <Field>
          <FieldLabel htmlFor={`${id}-status`}>Status</FieldLabel>
          <SearchableSelect
            emptyMessage="No matching statuses."
            id={`${id}-status`}
            items={STATUS_ITEMS}
            onValueChange={(value) => set("status", value)}
            searchPlaceholder="Search statuses…"
            value={values.status}
          />
        </Field>
      </div>
      <Field>
        <FieldLabel htmlFor={`${id}-release`}>Release</FieldLabel>
        <SearchableSelect
          emptyMessage="No matching releases."
          id={`${id}-release`}
          items={releaseItems}
          onValueChange={(value) => set("releaseId", value)}
          placeholder="Pick a release"
          renderItem={renderRelease}
          renderValue={renderRelease}
          searchPlaceholder="Search releases…"
          value={values.releaseId || null}
        />
        <FieldDescription>
          Missing one? Add it under Releases first.
        </FieldDescription>
      </Field>
      <Field orientation="horizontal">
        <FieldContent>
          <FieldLabel htmlFor={`${id}-cloud-init`}>Cloud-init</FieldLabel>
          <FieldDescription>
            The template takes the cloud-init user, SSH key and network config.
          </FieldDescription>
        </FieldContent>
        <Switch
          checked={values.cloudInitEnabled}
          id={`${id}-cloud-init`}
          onCheckedChange={(checked) => set("cloudInitEnabled", checked)}
        />
      </Field>
    </FormDialog>
  )
}
