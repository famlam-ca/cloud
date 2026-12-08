"use client"

import * as React from "react"
import { toast } from "sonner"

import { Checkbox } from "@/components/ui/checkbox"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { api } from "@/lib/api/client"
import type { OperatingSystemFamilyEnum } from "@/modules/catalog/schemas/operating-system"

import { FormDialog, useChanged } from "../shared/form-dialog"

// Mirrors `operatingSystemFamilyEnum` (client-safe copy).
const FAMILIES: OperatingSystemFamilyEnum[] = [
  "ubuntu",
  "debian",
  "fedora",
  "centos",
  "windows",
  "windows server",
]

export type ReleaseValues = {
  categoryId: string
  codename: string | null
  family: OperatingSystemFamilyEnum
  isLts: boolean
  version: string
}

export function ReleaseFormDialog({
  onOpenChange,
  open,
  release,
}: {
  onOpenChange: (open: boolean) => void
  open: boolean
  release?: ReleaseValues & { id: string }
}) {
  const id = React.useId()
  const utils = api.useUtils()
  const { data: categories = [] } = api.admin.template.categories.useQuery(
    undefined,
    { enabled: open },
  )

  const initial = React.useCallback(
    (): ReleaseValues =>
      release
        ? {
            categoryId: release.categoryId,
            codename: release.codename,
            family: release.family,
            isLts: release.isLts,
            version: release.version,
          }
        : {
            categoryId: categories.find((c) => c.name === "linux")?.id ?? "",
            codename: "",
            family: "ubuntu",
            isLts: false,
            version: "",
          },
    [categories, release],
  )

  const [values, setValues] = React.useState<ReleaseValues>(initial)
  // Categories load after opening, so also re-derive once they arrive.
  const categoriesLoaded = categories.length > 0
  const reopened = useChanged(open)
  const loaded = useChanged(categoriesLoaded)
  if (open && (reopened || (loaded && !release))) setValues(initial())

  const set = <K extends keyof ReleaseValues>(
    key: K,
    value: ReleaseValues[K],
  ) => setValues((prev) => ({ ...prev, [key]: value }))

  const onSuccess = async () => {
    toast.success(release ? "Release updated" : "Release added")
    onOpenChange(false)
    await utils.admin.template.invalidate()
  }
  const onError = (error: { message: string }) => toast.error(error.message)
  const create = api.admin.template.release.create.useMutation({
    onError,
    onSuccess,
  })
  const update = api.admin.template.release.update.useMutation({
    onError,
    onSuccess,
  })

  const payload = { ...values, codename: values.codename?.trim() || null }
  const category = categories.find((c) => c.id === values.categoryId)

  return (
    <FormDialog
      canSubmit={values.version.trim() !== "" && values.categoryId !== ""}
      description="Releases group templates by distribution and version."
      onOpenChange={onOpenChange}
      onSubmit={() =>
        release
          ? update.mutate({ id: release.id, ...payload })
          : create.mutate(payload)
      }
      open={open}
      pending={create.isPending || update.isPending}
      submitLabel={release ? "Save release" : "Add release"}
      title={release ? "Edit release" : "New release"}
    >
      <div className="grid grid-cols-2 gap-4">
        <Field>
          <FieldLabel htmlFor={`${id}-family`}>Family</FieldLabel>
          <Select
            onValueChange={(value) => value && set("family", value)}
            value={values.family}
          >
            <SelectTrigger className="capitalize" id={`${id}-family`}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {FAMILIES.map((family) => (
                <SelectItem className="capitalize" key={family} value={family}>
                  {family}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field>
          <FieldLabel htmlFor={`${id}-category`}>Category</FieldLabel>
          <Select
            onValueChange={(value) => value && set("categoryId", value)}
            value={values.categoryId}
          >
            <SelectTrigger className="capitalize" id={`${id}-category`}>
              <SelectValue>{category?.name ?? "Pick one"}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {categories.map((c) => (
                <SelectItem className="capitalize" key={c.id} value={c.id}>
                  {c.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-4">
        <Field>
          <FieldLabel htmlFor={`${id}-version`}>Version</FieldLabel>
          <Input
            id={`${id}-version`}
            onChange={(e) => set("version", e.target.value)}
            placeholder="26.04"
            value={values.version}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor={`${id}-codename`}>Codename</FieldLabel>
          <Input
            id={`${id}-codename`}
            onChange={(e) => set("codename", e.target.value)}
            placeholder="resolute raccoon"
            value={values.codename ?? ""}
          />
        </Field>
      </div>
      <Field orientation="horizontal">
        <Checkbox
          checked={values.isLts}
          id={`${id}-lts`}
          onCheckedChange={(checked) => set("isLts", checked === true)}
        />
        <FieldLabel htmlFor={`${id}-lts`}>Long-term support release</FieldLabel>
      </Field>
    </FormDialog>
  )
}
