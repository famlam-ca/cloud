"use client"

import * as React from "react"

import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { api } from "@/lib/api/client"
import { slugify } from "@/lib/slugify"
import { DEFAULT_OS_ICON } from "@/modules/catalog/ui/catalog-icon"

import { FormDialog, useChanged } from "../shared/form-dialog"
import { CatalogIconField } from "./icon-field"

export type CategoryValues = {
  icon: string | null
  name: string
  slug: string
}

const EMPTY: CategoryValues = { icon: null, name: "", slug: "" }

export function CategoryFormDialog({
  category,
  onOpenChange,
  open,
}: {
  category?: CategoryValues & { id: string }
  onOpenChange: (open: boolean) => void
  open: boolean
}) {
  const id = React.useId()
  const utils = api.useUtils()
  const initial = React.useCallback(
    (): CategoryValues =>
      category
        ? { icon: category.icon, name: category.name, slug: category.slug }
        : EMPTY,
    [category],
  )
  const [values, setValues] = React.useState<CategoryValues>(initial)
  const [slugTouched, setSlugTouched] = React.useState(!!category)

  if (useChanged(open) && open) {
    setValues(initial())
    setSlugTouched(!!category)
  }

  function set<K extends keyof CategoryValues>(
    key: K,
    value: CategoryValues[K],
  ) {
    setValues((prev) => ({ ...prev, [key]: value }))
  }

  async function onSuccess() {
    onOpenChange(false)
    await Promise.all([
      utils.admin.template.invalidate(),
      utils.operatingSystem.invalidate(),
      utils.instance.invalidate(),
    ])
  }
  const create = api.admin.template.category.create.useMutation({ onSuccess })
  const update = api.admin.template.category.update.useMutation({ onSuccess })
  const mutation = category ? update : create

  const valid =
    values.name.trim() !== "" &&
    /^[a-z0-9]+(-[a-z0-9]+)*$/.test(values.slug) &&
    values.slug.length >= 2

  return (
    <FormDialog
      canSubmit={valid}
      description="Categories are the tabs members choose an image from, such as Linux or Windows."
      error={mutation.error?.message}
      onOpenChange={(next) => {
        if (!next) mutation.reset()
        onOpenChange(next)
      }}
      onSubmit={() =>
        category
          ? update.mutate({ id: category.id, ...values })
          : create.mutate(values)
      }
      open={open}
      pending={create.isPending || update.isPending}
      submitLabel={category ? "Save category" : "Add category"}
      title={category ? `Edit ${category.name}` : "New category"}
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
            placeholder="BSD"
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
            placeholder="bsd"
            value={values.slug}
          />
        </Field>
      </div>
      <CatalogIconField
        fallback={DEFAULT_OS_ICON}
        hint="Families without an icon of their own show this one."
        id={`${id}-icon`}
        onChange={(icon) => set("icon", icon)}
        prefer="logo"
        value={values.icon}
      />
    </FormDialog>
  )
}
