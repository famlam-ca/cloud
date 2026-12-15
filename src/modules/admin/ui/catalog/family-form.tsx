"use client"

import Link from "next/link"
import * as React from "react"

import { SearchableSelect } from "@/components/searchable-select"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { api } from "@/lib/api/client"
import { slugify } from "@/lib/slugify"
import { getCategoryIcon } from "@/modules/catalog/ui/catalog-icon"

import { FormDialog, useChanged } from "../shared/form-dialog"
import { CatalogIconField } from "./icon-field"

export type FamilyValues = {
  categoryId: string
  icon: string | null
  name: string
  slug: string
}

export function FamilyFormDialog({
  family,
  onOpenChange,
  open,
}: {
  family?: FamilyValues & { id: string }
  onOpenChange: (open: boolean) => void
  open: boolean
}) {
  const id = React.useId()
  const utils = api.useUtils()
  const { data: categories = [] } = api.admin.template.category.list.useQuery(
    undefined,
    { enabled: open },
  )

  const initial = React.useCallback(
    (): FamilyValues =>
      family
        ? {
            categoryId: family.categoryId,
            icon: family.icon,
            name: family.name,
            slug: family.slug,
          }
        : {
            categoryId: categories.length === 1 ? categories[0].id : "",
            icon: null,
            name: "",
            slug: "",
          },
    [categories, family],
  )
  const [values, setValues] = React.useState<FamilyValues>(initial)
  const [slugTouched, setSlugTouched] = React.useState(!!family)

  // Categories load after opening, so also re-derive once they arrive.
  const reopened = useChanged(open)
  const loaded = useChanged(categories.length > 0)
  if (open && (reopened || (loaded && !family))) {
    setValues(initial())
    setSlugTouched(!!family)
  }

  function set<K extends keyof FamilyValues>(key: K, value: FamilyValues[K]) {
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
  const create = api.admin.template.family.create.useMutation({ onSuccess })
  const update = api.admin.template.family.update.useMutation({ onSuccess })
  const mutation = family ? update : create

  const category = categories.find((c) => c.id === values.categoryId)
  const categoryItems = categories.map((c) => ({
    icon: c.icon,
    keywords: [c.slug],
    label: c.name,
    value: c.id,
  }))

  const valid =
    values.name.trim() !== "" &&
    /^[a-z0-9]+(-[a-z0-9]+)*$/.test(values.slug) &&
    values.slug.length >= 2 &&
    values.categoryId !== ""

  return (
    <FormDialog
      canSubmit={valid}
      description="A family groups the releases of one operating system. Members see its name and icon when they pick an image."
      error={mutation.error?.message}
      onOpenChange={(next) => {
        if (!next) mutation.reset()
        onOpenChange(next)
      }}
      onSubmit={() =>
        family
          ? update.mutate({ id: family.id, ...values })
          : create.mutate(values)
      }
      open={open}
      pending={create.isPending || update.isPending}
      submitLabel={family ? "Save family" : "Add family"}
      title={family ? `Edit ${family.name}` : "New family"}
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
            placeholder="Rocky Linux"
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
            placeholder="rocky-linux"
            value={values.slug}
          />
        </Field>
      </div>
      <Field>
        <FieldLabel htmlFor={`${id}-category`}>Category</FieldLabel>
        <SearchableSelect
          emptyMessage="No matching categories."
          id={`${id}-category`}
          items={categoryItems}
          onValueChange={(value) => set("categoryId", value)}
          placeholder="Pick a category"
          renderItem={(item) => {
            const Icon = getCategoryIcon(item)
            return (
              <span className="flex items-center gap-2">
                <Icon aria-hidden className="size-4" />
                {item.label}
              </span>
            )
          }}
          renderValue={(item) => {
            const Icon = getCategoryIcon(item)
            return (
              <>
                <Icon aria-hidden className="size-4" />
                {item.label}
              </>
            )
          }}
          searchPlaceholder="Search categories…"
          value={values.categoryId || null}
        />
        <FieldDescription>
          Missing one?{" "}
          <Link href="/admin/templates/categories">Add a category</Link> first.
        </FieldDescription>
      </Field>
      <CatalogIconField
        defaultLabel={category ? `${category.name} icon` : "Category icon"}
        fallback={getCategoryIcon(category)}
        hint="Without one, the family shows its category's icon."
        id={`${id}-icon`}
        onChange={(icon) => set("icon", icon)}
        prefer="logo"
        value={values.icon}
      />
    </FormDialog>
  )
}
