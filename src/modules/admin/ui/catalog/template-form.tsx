"use client"

import * as React from "react"
import { toast } from "sonner"

import {
  Field,
  FieldContent,
  FieldDescription,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { env } from "@/env"
import { api } from "@/lib/api/client"
import { slugify } from "@/lib/slugify"

import { FormDialog, toInt, useChanged } from "../shared/form-dialog"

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
  /** Prefill for a new template, e.g. from the "In Proxmox" list. */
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

  const onSuccess = async () => {
    toast.success(template ? "Template updated" : "Template registered")
    onOpenChange(false)
    await Promise.all([
      utils.admin.template.invalidate(),
      utils.operatingSystem.invalidate(),
      utils.admin.overview.invalidate(),
    ])
  }
  const onError = (error: { message: string }) => toast.error(error.message)

  const create = api.admin.template.create.useMutation({ onError, onSuccess })
  const update = api.admin.template.update.useMutation({ onError, onSuccess })

  const release = releases.find((r) => r.id === values.releaseId)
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
      onOpenChange={onOpenChange}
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
          <Select
            onValueChange={(value) => value && set("status", value)}
            value={values.status}
          >
            <SelectTrigger className="capitalize" id={`${id}-status`}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(["active", "inactive", "deprecated"] as const).map((status) => (
                <SelectItem className="capitalize" key={status} value={status}>
                  {status}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      </div>
      <Field>
        <FieldLabel htmlFor={`${id}-release`}>Release</FieldLabel>
        <Select
          onValueChange={(value) => value && set("releaseId", value)}
          value={values.releaseId}
        >
          <SelectTrigger className="capitalize" id={`${id}-release`}>
            <SelectValue>
              {release
                ? `${release.family} ${release.version}${release.codename ? ` (${release.codename})` : ""}`
                : "Pick a release"}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {releases.map((r) => (
              <SelectItem className="capitalize" key={r.id} value={r.id}>
                {r.family} {r.version}
                {r.codename ? ` (${r.codename})` : ""}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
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
