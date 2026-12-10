"use client"

import { IconDisc } from "@tabler/icons-react"
import * as React from "react"
import { type Control, Controller, useWatch } from "react-hook-form"

import { Badge } from "@/components/ui/badge"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldLabel,
  FieldTitle,
} from "@/components/ui/field"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { api } from "@/lib/api/client"
import {
  getOperatingSystemCategoryIcon,
  getOperatingSystemFamilyIcon,
} from "@/modules/catalog/helpers/display"

import type { CreateInstanceValues } from "./steps"

export function ImageStep({
  control,
}: {
  control: Control<CreateInstanceValues>
}) {
  const [categories] = api.operatingSystem.category.list.useSuspenseQuery()
  const [operatingSystems] = api.operatingSystem.list.useSuspenseQuery()
  const selectedId = useWatch({ control, name: "operatingSystemId" })

  const images = operatingSystems.filter(
    (os) => os.status === "active" && os.release,
  )
  const availableCategories = categories.filter((category) =>
    images.some((os) => os.release?.categoryId === category.id),
  )

  const [categoryId, setCategoryId] = React.useState(
    () =>
      images.find((os) => os.id === selectedId)?.release?.categoryId ??
      availableCategories[0]?.id,
  )

  if (availableCategories.length === 0) {
    return (
      <Empty className="bg-muted/40 border border-dashed py-12">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <IconDisc />
          </EmptyMedia>
          <EmptyTitle>No images available</EmptyTitle>
          <EmptyDescription>
            There are no operating systems to install right now. Ask an admin to
            enable one in the catalog.
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    )
  }

  // Families in catalog order, newest version first within each.
  const families = new Map<string, typeof images>()
  for (const os of images) {
    if (os.release?.categoryId !== categoryId) continue
    const family = os.release.family
    families.set(family, [...(families.get(family) ?? []), os])
  }
  for (const list of families.values()) {
    list.sort((a, b) =>
      (b.release?.version ?? "").localeCompare(
        a.release?.version ?? "",
        undefined,
        { numeric: true },
      ),
    )
  }

  return (
    <div className="flex flex-col gap-6">
      {availableCategories.length > 1 && (
        <Tabs onValueChange={setCategoryId} value={categoryId}>
          <TabsList className="max-sm:w-full">
            {availableCategories.map((category) => {
              const Icon = getOperatingSystemCategoryIcon(category.name)
              return (
                <TabsTrigger
                  className="gap-2 px-4 capitalize"
                  key={category.id}
                  value={category.id}
                >
                  <Icon className="size-4" />
                  {category.name}
                </TabsTrigger>
              )
            })}
          </TabsList>
        </Tabs>
      )}

      <Controller
        control={control}
        name="operatingSystemId"
        render={({ field, fieldState }) => (
          <>
            <RadioGroup
              aria-label="Operating system"
              className="gap-6"
              name={field.name}
              onValueChange={field.onChange}
              value={field.value}
            >
              {[...families].map(([family, list]) => {
                const FamilyIcon = getOperatingSystemFamilyIcon(
                  list[0]?.release?.family,
                )

                return (
                  <section className="flex flex-col gap-3" key={family}>
                    <h3 className="flex items-center gap-2 text-sm font-medium capitalize">
                      <FamilyIcon className="size-4" />
                      {family}
                    </h3>
                    <div className="grid gap-3 @lg:grid-cols-2 @4xl:grid-cols-3">
                      {list.map((os) => {
                        const id = `os-${os.slug}`
                        return (
                          <FieldLabel htmlFor={id} key={os.id}>
                            <Field orientation="horizontal">
                              <FamilyIcon className="size-9 shrink-0" />
                              <FieldContent className="min-w-0">
                                <FieldTitle className="flex-wrap">
                                  {os.name}
                                  {os.release?.isLts && (
                                    <Badge variant="secondary">LTS</Badge>
                                  )}
                                </FieldTitle>
                                <FieldDescription className="truncate capitalize">
                                  {os.release?.codename ??
                                    `Version ${os.release?.version}`}
                                </FieldDescription>
                              </FieldContent>
                              <RadioGroupItem
                                aria-invalid={fieldState.invalid}
                                id={id}
                                value={os.id}
                              />
                            </Field>
                          </FieldLabel>
                        )
                      })}
                    </div>
                  </section>
                )
              })}
            </RadioGroup>
            {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
          </>
        )}
      />
    </div>
  )
}
