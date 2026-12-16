"use client"

import { IconInfoCircle, IconSparkles } from "@tabler/icons-react"
import type { inferRouterOutputs } from "@trpc/server"
import * as React from "react"

import { SearchableSelect } from "@/components/searchable-select"
import { Alert, AlertDescription } from "@/components/ui/alert"
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { slugify } from "@/lib/slugify"
import {
  getCategoryIcon,
  getFamilyIcon,
} from "@/modules/catalog/ui/catalog-icon"
import type { AppRouter } from "@/server/api/root"

import type { ResolvedRelease } from "../../helpers/release-resolver"
import { findFamily } from "../../helpers/release-resolver"
import type { TemplateReleaseInput } from "../../schemas/template-release"
import { templateReleaseInputSchema } from "../../schemas/template-release"
import { CatalogIconField } from "./icon-field"

type TemplateOutputs = inferRouterOutputs<AppRouter>["admin"]["template"]
type Family = TemplateOutputs["family"]["list"][number]
type Category = TemplateOutputs["category"]["list"][number]
type Release = TemplateOutputs["release"]["list"][number]

export const NEW_FAMILY = "__new-family__"
const NEW_LINUX = "__new-linux__"

export type ReleaseDraft = {
  categoryId: string | null
  codename: string
  familyIcon: string | null
  familyId: string
  familyName: string
  familySlug: string
  isLts: boolean
  version: string
}

function linuxCategory(categories: readonly Category[]) {
  return (
    categories.find(
      (c) => c.slug === "linux" || c.name.toLowerCase() === "linux",
    ) ?? null
  )
}

export function draftFromResolved(
  resolved: ResolvedRelease | null,
  families: readonly Family[],
  categories: readonly Category[],
): ReleaseDraft {
  const family = resolved ? findFamily(families, resolved.family) : null
  return {
    categoryId: linuxCategory(categories)?.id ?? null,
    codename: resolved?.codename ?? "",
    familyIcon: resolved?.family.icon ?? null,
    familyId:
      family?.id ?? (resolved || families.length === 0 ? NEW_FAMILY : ""),
    familyName: resolved?.family.name ?? "",
    familySlug: resolved?.family.slug ?? "",
    isLts: resolved?.isLts ?? false,
    version: resolved?.version ?? "",
  }
}

export function draftToInput(draft: ReleaseDraft): TemplateReleaseInput {
  return {
    codename: draft.codename.trim() || null,
    family:
      draft.familyId === NEW_FAMILY
        ? {
            categoryId: draft.categoryId,
            icon: draft.familyIcon,
            kind: "new",
            name: draft.familyName.trim(),
            slug: draft.familySlug.trim(),
          }
        : { id: draft.familyId, kind: "existing" },
    isLts: draft.isLts,
    version: draft.version.trim(),
  }
}

export function draftIssues(draft: ReleaseDraft) {
  const parsed = templateReleaseInputSchema.safeParse(draftToInput(draft))
  const issues = new Map<string, string>()
  for (const issue of parsed.error?.issues ?? []) {
    const key = issue.path.join(".")
    if (!issues.has(key)) issues.set(key, issue.message)
  }
  if (draft.familyId === "") issues.set("family", "Pick a family")
  return issues
}

export function TemplateReleaseStep({
  categories,
  draft,
  families,
  onChange,
  releases,
  resolved,
}: {
  categories: readonly Category[]
  draft: ReleaseDraft
  families: readonly Family[]
  onChange: (draft: ReleaseDraft) => void
  releases: readonly Release[]
  resolved: ResolvedRelease | null
}) {
  const id = React.useId()
  const issues = draftIssues(draft)
  const newFamily = draft.familyId === NEW_FAMILY

  function set<K extends keyof ReleaseDraft>(key: K, value: ReleaseDraft[K]) {
    onChange({ ...draft, [key]: value })
  }

  const familyItems = [
    ...families.map((family) => ({
      family,
      keywords: [family.slug, family.category?.name ?? ""],
      label: family.name,
      value: family.id,
    })),
    {
      family: null,
      keywords: ["new", "create"],
      label: draft.familyName.trim()
        ? `New family: ${draft.familyName.trim()}`
        : "New family",
      value: NEW_FAMILY,
    },
  ]
  function renderFamily(item: (typeof familyItems)[number]) {
    const Icon = item.family ? getFamilyIcon(item.family) : IconSparkles
    return (
      <span className="flex min-w-0 items-center gap-2">
        <Icon aria-hidden className="size-4" />
        <span className="truncate">{item.label}</span>
      </span>
    )
  }

  const linux = linuxCategory(categories)
  const categoryItems = [
    ...categories.map((c) => ({ label: c.name, value: c.id })),
    ...(linux ? [] : [{ label: "Linux (new category)", value: NEW_LINUX }]),
  ]
  const category = categories.find((c) => c.id === draft.categoryId)

  const existingRelease = newFamily
    ? null
    : releases.find(
        (r) =>
          r.familyId === draft.familyId &&
          r.version.toLowerCase() === draft.version.trim().toLowerCase(),
      )

  return (
    <>
      <Alert variant="info">
        <IconInfoCircle />
        <AlertDescription>
          {resolved
            ? `Recognised from the ${resolved.source === "url" ? "cloud image URL" : "template name"}. Check it before saving; the release is created together with the template.`
            : "Couldn't recognise the release from the image URL or the name. Fill it in; it's created together with the template."}
        </AlertDescription>
      </Alert>

      <Field data-invalid={issues.has("family")}>
        <FieldLabel htmlFor={`${id}-family`}>Family</FieldLabel>
        <SearchableSelect
          emptyMessage="No matching families."
          id={`${id}-family`}
          items={familyItems}
          onValueChange={(value) => set("familyId", value)}
          placeholder="Pick a family"
          renderItem={renderFamily}
          renderValue={renderFamily}
          searchPlaceholder="Search families…"
          value={draft.familyId || null}
        />
        {issues.has("family") ? (
          <FieldError>{issues.get("family")}</FieldError>
        ) : null}
      </Field>

      {newFamily ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field data-invalid={issues.has("family.name")}>
              <FieldLabel htmlFor={`${id}-family-name`}>Family name</FieldLabel>
              <Input
                id={`${id}-family-name`}
                onChange={(e) => {
                  const name = e.target.value
                  const followsName =
                    draft.familySlug === slugify(draft.familyName)
                  onChange({
                    ...draft,
                    familyName: name,
                    familySlug: followsName ? slugify(name) : draft.familySlug,
                  })
                }}
                placeholder="Rocky Linux"
                value={draft.familyName}
              />
              {issues.has("family.name") ? (
                <FieldError>{issues.get("family.name")}</FieldError>
              ) : null}
            </Field>
            <Field data-invalid={issues.has("family.slug")}>
              <FieldLabel htmlFor={`${id}-family-slug`}>Family slug</FieldLabel>
              <Input
                className="font-mono"
                id={`${id}-family-slug`}
                onChange={(e) => set("familySlug", e.target.value)}
                placeholder="rocky-linux"
                value={draft.familySlug}
              />
              {issues.has("family.slug") ? (
                <FieldError>{issues.get("family.slug")}</FieldError>
              ) : null}
            </Field>
          </div>
          <Field>
            <FieldLabel htmlFor={`${id}-category`}>Category</FieldLabel>
            <SearchableSelect
              emptyMessage="No matching categories."
              id={`${id}-category`}
              items={categoryItems}
              onValueChange={(value) =>
                set("categoryId", value === NEW_LINUX ? null : value)
              }
              searchPlaceholder="Search categories…"
              value={draft.categoryId ?? NEW_LINUX}
            />
          </Field>
          <CatalogIconField
            defaultLabel={category ? `${category.name} icon` : "Category icon"}
            fallback={getCategoryIcon(category)}
            hint="Without one, the family shows its category's icon."
            id={`${id}-icon`}
            onChange={(icon) => set("familyIcon", icon)}
            prefer="logo"
            value={draft.familyIcon}
          />
        </>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field data-invalid={issues.has("version")}>
          <FieldLabel htmlFor={`${id}-version`}>Version</FieldLabel>
          <Input
            id={`${id}-version`}
            onChange={(e) => set("version", e.target.value)}
            placeholder="24.04"
            value={draft.version}
          />
          {issues.has("version") ? (
            <FieldError>{issues.get("version")}</FieldError>
          ) : null}
        </Field>
        <Field>
          <FieldLabel htmlFor={`${id}-codename`}>
            Codename (optional)
          </FieldLabel>
          <Input
            id={`${id}-codename`}
            onChange={(e) => set("codename", e.target.value)}
            placeholder="noble numbat"
            value={draft.codename}
          />
        </Field>
      </div>

      <Field orientation="horizontal">
        <FieldContent>
          <FieldLabel htmlFor={`${id}-lts`}>Long-term support</FieldLabel>
          <FieldDescription>Shown as an LTS badge.</FieldDescription>
        </FieldContent>
        <Switch
          checked={draft.isLts}
          id={`${id}-lts`}
          onCheckedChange={(checked) => set("isLts", checked)}
        />
      </Field>

      {existingRelease ? (
        <Alert variant="info">
          <IconInfoCircle />
          <AlertDescription>
            {existingRelease.family.name} {existingRelease.version} already
            exists, so the template uses it and nothing new is created.
          </AlertDescription>
        </Alert>
      ) : null}
    </>
  )
}
