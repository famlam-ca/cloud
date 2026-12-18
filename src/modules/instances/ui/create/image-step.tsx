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
import { Skeleton } from "@/components/ui/skeleton"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { api } from "@/lib/api/client"
import { releaseLabel } from "@/modules/catalog/helpers/display"
import {
  getCategoryIcon,
  getFamilyIcon,
} from "@/modules/catalog/ui/catalog-icon"

import type { CreateInstanceValues } from "./steps"

export function ImageStep({
  control,
}: {
  control: Control<CreateInstanceValues>
}) {
  const [categories] = api.operatingSystem.category.list.useSuspenseQuery()
  const [operatingSystems] = api.operatingSystem.list.useSuspenseQuery()
  const selectedId = useWatch({ control, name: "operatingSystemId" })

  const images = operatingSystems.flatMap((os) => {
    const family = os.release?.family
    return os.status === "active" && os.release && family
      ? [{ ...os, family, release: os.release }]
      : []
  })
  const availableCategories = categories.filter((category) =>
    images.some((os) => os.family.categoryId === category.id),
  )

  const [categoryId, setCategoryId] = React.useState(
    () =>
      images.find((os) => os.id === selectedId)?.family.categoryId ??
      availableCategories[0]?.id,
  )

  if (availableCategories.length === 0) {
    return (
      <Empty className="border border-dashed bg-muted/40 py-12">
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

  const families = new Map<string, typeof images>()
  for (const os of images.toSorted((a, b) =>
    a.family.name.localeCompare(b.family.name),
  )) {
    if (os.family.categoryId !== categoryId) continue
    families.set(os.family.id, [...(families.get(os.family.id) ?? []), os])
  }
  for (const list of families.values()) {
    list.sort((a, b) =>
      b.release.version.localeCompare(a.release.version, undefined, {
        numeric: true,
      }),
    )
  }

  return (
    <div className="flex flex-col gap-6">
      {availableCategories.length > 1 && (
        <Tabs onValueChange={setCategoryId} value={categoryId}>
          <TabsList className="max-sm:w-full">
            {availableCategories.map((category) => {
              const Icon = getCategoryIcon(category)
              return (
                <TabsTrigger
                  className="gap-2 px-4"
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
              {[...families].map(([familyId, list]) => {
                const family = list[0]?.family
                const FamilyIcon = getFamilyIcon(family)

                return (
                  <section className="flex flex-col gap-3" key={familyId}>
                    <h3 className="flex items-center gap-2 text-sm font-medium">
                      <FamilyIcon className="size-4" />
                      {family?.name}
                    </h3>
                    <div className="grid grid-cols-1 gap-3 @lg:grid-cols-2 @4xl:grid-cols-3">
                      {list.map((os) => {
                        const id = `os-${os.slug}`
                        return (
                          <FieldLabel htmlFor={id} key={os.id}>
                            <Field orientation="horizontal">
                              <FamilyIcon className="size-9 shrink-0" />
                              <FieldContent className="min-w-0">
                                <FieldTitle className="flex-wrap wrap-anywhere">
                                  {os.name}
                                  {os.release.isLts && (
                                    <Badge variant="secondary">LTS</Badge>
                                  )}
                                </FieldTitle>
                                <FieldDescription className="truncate capitalize">
                                  {releaseLabel(os.release)}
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

/** Shaped like the image step: category tabs, a family heading and cards. */
export function ImageStepSkeleton() {
  return (
    <div aria-busy="true" className="flex flex-col gap-6">
      <Skeleton className="h-10 w-64 max-sm:w-full" />
      <section className="flex flex-col gap-3">
        <Skeleton className="h-5 w-28" />
        <div className="grid grid-cols-1 gap-3 @lg:grid-cols-2 @4xl:grid-cols-3">
          {Array.from({ length: 3 }, (_, i) => (
            <Skeleton className="h-18.5 rounded-lg" key={i} />
          ))}
        </div>
      </section>
    </div>
  )
}
