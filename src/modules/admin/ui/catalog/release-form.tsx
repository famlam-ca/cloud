"use client"

import Link from "next/link"
import * as React from "react"

import { SearchableSelect } from "@/components/searchable-select"
import { Checkbox } from "@/components/ui/checkbox"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { api } from "@/lib/api/client"
import { getFamilyIcon } from "@/modules/catalog/ui/catalog-icon"

import { FormDialog, useChanged } from "../shared/form-dialog"

export type ReleaseValues = {
  codename: string | null
  familyId: string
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
  const { data: families = [] } = api.admin.template.family.list.useQuery(
    undefined,
    { enabled: open },
  )

  const initial = React.useCallback(
    (): ReleaseValues =>
      release
        ? {
            codename: release.codename,
            familyId: release.familyId,
            isLts: release.isLts,
            version: release.version,
          }
        : {
            codename: "",
            familyId: families.length === 1 ? families[0].id : "",
            isLts: false,
            version: "",
          },
    [families, release],
  )

  const [values, setValues] = React.useState<ReleaseValues>(initial)
  const reopened = useChanged(open)
  const loaded = useChanged(families.length > 0)
  if (open && (reopened || (loaded && !release))) setValues(initial())

  function set<K extends keyof ReleaseValues>(key: K, value: ReleaseValues[K]) {
    setValues((prev) => ({ ...prev, [key]: value }))
  }

  async function onSuccess() {
    onOpenChange(false)
    await utils.admin.template.invalidate()
  }
  const create = api.admin.template.release.create.useMutation({ onSuccess })
  const update = api.admin.template.release.update.useMutation({ onSuccess })
  const mutation = release ? update : create

  const payload = { ...values, codename: values.codename?.trim() || null }
  const familyItems = families.map((family) => ({
    family,
    keywords: [family.slug, family.category?.name ?? ""],
    label: family.name,
    value: family.id,
  }))

  function renderFamily(item: (typeof familyItems)[number]) {
    const Icon = getFamilyIcon(item.family)
    return (
      <>
        <Icon aria-hidden className="size-4" />
        <span className="truncate">{item.label}</span>
      </>
    )
  }

  return (
    <FormDialog
      canSubmit={values.version.trim() !== "" && values.familyId !== ""}
      description="Releases group templates by family and version."
      error={mutation.error?.message}
      onOpenChange={(next) => {
        if (!next) mutation.reset()
        onOpenChange(next)
      }}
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
      <Field>
        <FieldLabel htmlFor={`${id}-family`}>Family</FieldLabel>
        <SearchableSelect
          emptyMessage="No matching families."
          id={`${id}-family`}
          items={familyItems}
          onValueChange={(value) => set("familyId", value)}
          placeholder="Pick a family"
          renderItem={(item) => (
            <span className="flex min-w-0 flex-1 items-center gap-2">
              {renderFamily(item)}
              <span className="ml-auto shrink-0 pl-2 text-xs text-muted-foreground">
                {item.family.category?.name}
              </span>
            </span>
          )}
          renderValue={renderFamily}
          searchPlaceholder="Search families…"
          value={values.familyId || null}
        />
        <FieldDescription>
          Missing one?{" "}
          <Link href="/admin/templates/families">Add a family</Link> first.
        </FieldDescription>
      </Field>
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
