"use client"

import {
  IconAlertTriangle,
  IconCircleCheck,
  IconCloudDownload,
  IconSparkles,
} from "@tabler/icons-react"
import Link from "next/link"
import * as React from "react"

import { SearchableSelect } from "@/components/searchable-select"
import { Alert, AlertAction, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle,
} from "@/components/ui/item"
import { Switch } from "@/components/ui/switch"
import { env } from "@/env"
import { api } from "@/lib/api/client"
import { getFamilyIcon } from "@/modules/catalog/ui/catalog-icon"

import {
  findFamily,
  resolveRelease,
  resolveReleaseFromUrl,
  suggestTemplateName,
  templateSlug,
  versionsMatch,
} from "../../helpers/release-resolver"
import { imageFileName } from "../../helpers/template-image"
import { imageUrlSchema } from "../../schemas/template-build"
import { FormDialog, toInt, useChanged } from "../shared/form-dialog"
import type { ReleaseDraft } from "./template-release-step"
import {
  TemplateReleaseStep,
  draftFromResolved,
  draftIssues,
  draftToInput,
} from "./template-release-step"

function releaseLabel(release: {
  codename: string | null
  family: { name: string }
  version: string
}) {
  return `${release.family.name} ${release.version}${release.codename ? ` (${release.codename})` : ""}`
}

const NEW_RELEASE = "__new-release__"

const STATUS_ITEMS = [
  { label: "Active", value: "active" },
  { label: "Inactive", value: "inactive" },
  { label: "Deprecated", value: "deprecated" },
] as const

export type TemplateValues = {
  cloudInitEnabled: boolean
  imageUrl: string
  name: string
  pveVmid: number
  releaseId: string
  slug: string
  status: "active" | "inactive" | "deprecated"
}

const [VMID_MIN, VMID_MAX] = env.NEXT_PUBLIC_PROXMOX_TEMPLATE_VMID_RANGE

export function TemplateFormDialog({
  defaults,
  mode = "manual",
  onCreated,
  onOpenChange,
  open,
  template,
}: {
  defaults?: Partial<TemplateValues>
  mode?: "image" | "manual"
  onCreated?: (created: {
    id: string
    imageUrl: string | null
    proxmox: "missing" | "template"
  }) => void
  onOpenChange: (open: boolean) => void
  open: boolean
  template?: Omit<TemplateValues, "imageUrl"> & {
    id: string
    imageUrl: string | null
  }
}) {
  const id = React.useId()
  const utils = api.useUtils()
  const releaseQuery = api.admin.template.release.list.useQuery(undefined, {
    enabled: open,
  })
  const releases = releaseQuery.data ?? []
  const creating = !template
  const fromImage = creating && mode === "image"
  const showImageUrl = !creating || fromImage
  const { data: families = [] } = api.admin.template.family.list.useQuery(
    undefined,
    { enabled: open && creating },
  )
  const { data: categories = [] } = api.admin.template.category.list.useQuery(
    undefined,
    { enabled: open && creating },
  )

  const initial = React.useCallback(
    (): TemplateValues =>
      template
        ? {
            cloudInitEnabled: template.cloudInitEnabled,
            imageUrl: template.imageUrl ?? "",
            name: template.name,
            pveVmid: template.pveVmid,
            releaseId: template.releaseId,
            slug: template.slug,
            status: template.status,
          }
        : {
            cloudInitEnabled: true,
            imageUrl: "",
            name: "",
            pveVmid: VMID_MIN,
            releaseId: "",
            slug: "",
            status: "inactive",
            ...defaults,
          },
    [defaults, template],
  )

  const suggestVmid = open && !template && defaults?.pveVmid === undefined
  const suggestion = api.admin.template.nextVmid.useQuery(undefined, {
    enabled: suggestVmid,
    retry: false,
    staleTime: 0,
  })
  const suggestedVmid = suggestVmid ? (suggestion.data?.vmid ?? null) : null

  const [values, setValues] = React.useState<TemplateValues>(initial)
  const [nameTouched, setNameTouched] = React.useState(!!template)
  const [slugTouched, setSlugTouched] = React.useState(!!template)
  const [releaseTouched, setReleaseTouched] = React.useState(!!template)
  const [vmidTouched, setVmidTouched] = React.useState(false)
  const [step, setStep] = React.useState<"url" | "details" | "release">(
    "details",
  )
  const [draft, setDraft] = React.useState<ReleaseDraft | null>(null)
  const [draftFor, setDraftFor] = React.useState("")

  if (useChanged(open) && open) {
    const next = initial()
    setValues(
      suggestedVmid === null ? next : { ...next, pveVmid: suggestedVmid },
    )
    setNameTouched(!!template)
    setSlugTouched(!!template)
    setReleaseTouched(!!template)
    setVmidTouched(false)
    setStep(fromImage ? "url" : "details")
    setDraft(null)
  }
  if (
    open &&
    creating &&
    releaseQuery.isSuccess &&
    releases.length === 0 &&
    values.releaseId === ""
  ) {
    setValues((prev) => ({ ...prev, releaseId: NEW_RELEASE }))
  }
  if (
    useChanged(suggestion.dataUpdatedAt) &&
    suggestedVmid !== null &&
    !vmidTouched
  ) {
    setValues((prev) => ({ ...prev, pveVmid: suggestedVmid }))
  }

  function vmidHint() {
    const range = `${VMID_MIN}–${VMID_MAX}`
    if (!suggestVmid || vmidTouched) return range
    if (suggestion.isPending) return `Finding a free VMID… (${range})`
    if (suggestion.error) return range
    if (suggestion.data.vmid === null) return `No free VMID left in ${range}`
    if (!suggestion.data.proxmoxChecked) {
      return `Proxmox couldn't be checked; make sure it's free (${range})`
    }
    return `Next free VMID (${range})`
  }

  const set = <K extends keyof TemplateValues>(
    key: K,
    value: TemplateValues[K],
  ) => setValues((prev) => ({ ...prev, [key]: value }))

  function applyImageSuggestions() {
    const recognised = resolveReleaseFromUrl(values.imageUrl.trim())
    if (!recognised) return

    setValues((prev) => {
      const name = nameTouched ? prev.name : suggestTemplateName(recognised)
      const existing = recognised.version
        ? releases.find(
            (r) =>
              !!findFamily([r.family], recognised.family) &&
              r.version.toLowerCase() === recognised.version?.toLowerCase(),
          )
        : undefined
      return {
        ...prev,
        name,
        releaseId: releaseTouched
          ? prev.releaseId
          : (existing?.id ?? NEW_RELEASE),
        slug: slugTouched ? prev.slug : templateSlug(name),
      }
    })
  }

  async function onSuccess() {
    onOpenChange(false)
    await Promise.all([
      utils.admin.template.invalidate(),
      utils.operatingSystem.invalidate(),
      utils.admin.overview.invalidate(),
    ])
  }

  const create = api.admin.template.create.useMutation({
    async onSuccess(created, variables) {
      await onSuccess()
      onCreated?.({ ...created, imageUrl: variables.imageUrl })
    },
  })
  const update = api.admin.template.update.useMutation({ onSuccess })
  const mutation = template ? update : create

  const releaseItems = [
    ...(creating
      ? [
          {
            family: null,
            keywords: ["new", "create", "add"],
            label: "New release from these details",
            value: NEW_RELEASE,
          },
        ]
      : []),
    ...releases.map((r) => ({
      family: r.family,
      keywords: [r.family.slug, r.codename ?? ""],
      label: releaseLabel(r),
      value: r.id,
    })),
  ]
  function renderRelease(item: (typeof releaseItems)[number]) {
    const Icon = item.family ? getFamilyIcon(item.family) : IconSparkles
    return (
      <span className="flex min-w-0 items-center gap-2">
        <Icon aria-hidden className="size-4" />
        <span className="truncate">{item.label}</span>
      </span>
    )
  }

  const imageUrl = values.imageUrl.trim()
  const imageUrlError =
    imageUrl === ""
      ? null
      : (imageUrlSchema.safeParse(imageUrl).error?.issues[0]?.message ?? null)
  const input = { ...values, imageUrl: imageUrl || null }

  const newRelease = creating && values.releaseId === NEW_RELEASE
  const resolverInput = {
    imageUrl: imageUrlError ? null : imageUrl || null,
    name: values.name,
    slug: values.slug,
  }
  const resolved = resolveRelease(resolverInput)

  const selected = releases.find((r) => r.id === values.releaseId)
  const fromUrl = resolverInput.imageUrl
    ? resolveReleaseFromUrl(resolverInput.imageUrl)
    : null
  const mismatch =
    selected && fromUrl?.version
      ? !findFamily([selected.family], fromUrl.family) ||
        !versionsMatch(selected.version, fromUrl.version)
      : false
  const matchingRelease =
    mismatch && fromUrl?.version
      ? releases.find(
          (r) =>
            !!findFamily([r.family], fromUrl.family) &&
            versionsMatch(r.version, fromUrl.version ?? ""),
        )
      : undefined

  function goToReleaseStep() {
    const key = JSON.stringify(resolverInput)
    if (!draft || key !== draftFor) {
      setDraft(draftFromResolved(resolved, families, categories))
      setDraftFor(key)
    }
    setStep("release")
  }

  const valid =
    !imageUrlError &&
    (!fromImage || imageUrl !== "") &&
    values.name.trim() !== "" &&
    /^[a-z0-9]+([.-][a-z0-9]+)*$/.test(values.slug) &&
    values.pveVmid >= VMID_MIN &&
    values.pveVmid <= VMID_MAX &&
    values.releaseId !== ""

  const onUrlStep = fromImage && step === "url"
  const onReleaseStep = step === "release" && newRelease && !!draft
  const pending = create.isPending || update.isPending

  function submit() {
    if (onUrlStep) {
      applyImageSuggestions()
      setStep("details")
    } else if (template) {
      update.mutate({ id: template.id, ...input })
    } else if (!newRelease) {
      create.mutate({ ...input, releaseId: values.releaseId })
    } else if (!onReleaseStep) {
      goToReleaseStep()
    } else if (draft) {
      create.mutate({
        ...input,
        newRelease: draftToInput(draft),
        releaseId: null,
      })
    }
  }

  const existingForDraft =
    draft && draft.familyId
      ? releases.find(
          (r) =>
            r.familyId === draft.familyId &&
            r.version.toLowerCase() === draft.version.trim().toLowerCase(),
        )
      : undefined

  function imageUrlField() {
    const recognised = fromImage && !imageUrlError && imageUrl ? fromUrl : null
    return (
      <Field data-invalid={!!imageUrlError}>
        <FieldLabel htmlFor={`${id}-image`}>
          {fromImage ? "Cloud image URL" : "Cloud image URL (optional)"}
        </FieldLabel>
        <Input
          className="font-mono"
          id={`${id}-image`}
          inputMode="url"
          onChange={(e) => set("imageUrl", e.target.value)}
          placeholder="https://cloud-images.ubuntu.com/noble/current/noble-server-cloudimg-amd64.img"
          value={values.imageUrl}
        />
        {imageUrlError ? (
          <FieldError>{imageUrlError}</FieldError>
        ) : !fromImage ? (
          <FieldDescription>
            Lets you build or rebuild the Proxmox template from the
            distribution&apos;s image.
          </FieldDescription>
        ) : recognised ? (
          <FieldDescription className="flex items-center gap-1.5">
            <IconCircleCheck
              aria-hidden
              className="size-4 shrink-0 text-green-600 dark:text-green-500"
            />
            <span>
              Recognised {suggestTemplateName(recognised)}
              {recognised.codename ? ` (${recognised.codename})` : ""}.
            </span>
          </FieldDescription>
        ) : imageUrl ? (
          <FieldDescription>
            Not a distribution this recognises; you fill in the details next.
          </FieldDescription>
        ) : (
          <FieldDescription>
            A .qcow2, .img, .raw or .vmdk image, e.g. from
            cloud-images.ubuntu.com or cloud.debian.org.
          </FieldDescription>
        )}
      </Field>
    )
  }

  function imageSummary() {
    const Icon = fromUrl
      ? getFamilyIcon({ icon: fromUrl.family.icon })
      : IconCloudDownload
    return (
      <Item size="sm" variant="muted">
        <ItemMedia variant="icon">
          <Icon aria-hidden />
        </ItemMedia>
        <ItemContent className="min-w-0">
          <ItemTitle>
            {fromUrl ? suggestTemplateName(fromUrl) : "Cloud image"}
          </ItemTitle>
          <ItemDescription className="truncate font-mono text-xs">
            {imageFileName(imageUrl) || imageUrl}
          </ItemDescription>
        </ItemContent>
        <ItemActions>
          <Button
            onClick={() => {
              create.reset()
              setStep("url")
            }}
            size="xs"
            type="button"
            variant="ghost"
          >
            Change
          </Button>
        </ItemActions>
      </Item>
    )
  }

  function detailsFields() {
    return (
      <>
        {fromImage ? imageSummary() : null}
        <div className="grid grid-cols-2 gap-4">
          <Field>
            <FieldLabel htmlFor={`${id}-name`}>Name</FieldLabel>
            <Input
              id={`${id}-name`}
              onChange={(e) => {
                setNameTouched(true)
                set("name", e.target.value)
                if (!slugTouched) set("slug", templateSlug(e.target.value))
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
              onChange={(e) => {
                setVmidTouched(true)
                set("pveVmid", toInt(e.target.value))
              }}
              type="number"
              value={values.pveVmid}
            />
            <FieldDescription>{vmidHint()}</FieldDescription>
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
            <FieldDescription>
              Active needs a template at this VMID in Proxmox.
            </FieldDescription>
          </Field>
        </div>
        {showImageUrl && !fromImage ? imageUrlField() : null}
        <Field>
          <FieldLabel htmlFor={`${id}-release`}>Release</FieldLabel>
          <SearchableSelect
            emptyMessage="No matching releases."
            id={`${id}-release`}
            items={releaseItems}
            onValueChange={(value) => {
              setReleaseTouched(true)
              set("releaseId", value)
            }}
            placeholder="Pick a release"
            renderItem={renderRelease}
            renderValue={renderRelease}
            searchPlaceholder="Search releases…"
            value={values.releaseId || null}
          />
          {newRelease ? (
            <FieldDescription>
              {resolved?.version
                ? `Looks like ${resolved.family.name} ${resolved.version}${resolved.isLts ? " LTS" : ""}; you confirm it in the next step.`
                : resolved
                  ? `Looks like ${resolved.family.name}; you fill in the version in the next step.`
                  : "You fill in the family and version in the next step."}
            </FieldDescription>
          ) : (
            <FieldDescription>
              Missing one? {creating ? "Pick New release, or " : null}
              <Link
                href="/admin/templates/releases"
                onClick={() => onOpenChange(false)}
              >
                {creating ? "add one under Releases" : "Add a release"}
              </Link>
              {creating ? "." : " first."}
            </FieldDescription>
          )}
          {mismatch && fromUrl ? (
            <Alert variant="warning">
              <IconAlertTriangle />
              <AlertDescription>
                The image looks like {fromUrl.family.name} {fromUrl.version},
                not {selected ? releaseLabel(selected) : "this release"}.
              </AlertDescription>
              {matchingRelease ? (
                <AlertAction>
                  <Button
                    onClick={() => {
                      setReleaseTouched(true)
                      set("releaseId", matchingRelease.id)
                    }}
                    size="xs"
                    type="button"
                    variant="outline"
                  >
                    Use {releaseLabel(matchingRelease)}
                  </Button>
                </AlertAction>
              ) : creating ? (
                <AlertAction>
                  <Button
                    onClick={() => {
                      setReleaseTouched(true)
                      set("releaseId", NEW_RELEASE)
                    }}
                    size="xs"
                    type="button"
                    variant="outline"
                  >
                    Create it instead
                  </Button>
                </AlertAction>
              ) : null}
            </Alert>
          ) : null}
        </Field>
        <Field orientation="horizontal">
          <FieldContent>
            <FieldLabel htmlFor={`${id}-cloud-init`}>Cloud-init</FieldLabel>
            <FieldDescription>
              The template takes the cloud-init user, SSH key and network
              config.
            </FieldDescription>
          </FieldContent>
          <Switch
            checked={values.cloudInitEnabled}
            id={`${id}-cloud-init`}
            onCheckedChange={(checked) => set("cloudInitEnabled", checked)}
          />
        </Field>
      </>
    )
  }

  return (
    <FormDialog
      canSubmit={
        onUrlStep
          ? imageUrl !== "" && !imageUrlError
          : onReleaseStep
            ? draftIssues(draft).size === 0
            : valid
      }
      description={
        onUrlStep
          ? "Paste the URL of a distribution's cloud image. The name, slug and release are filled in from it next; once saved, you build the Proxmox template from it."
          : onReleaseStep
            ? "Check the release this template belongs to before both are saved."
            : fromImage
              ? "Filled in from the image. Change anything that's off."
              : "Points at a Proxmox template members can clone. While inactive, the VMID may still be free until the template exists."
      }
      error={mutation.error?.message}
      onBack={
        onReleaseStep
          ? () => {
              create.reset()
              setStep("details")
            }
          : fromImage && step === "details"
            ? () => {
                create.reset()
                setStep("url")
              }
            : undefined
      }
      onOpenChange={(next) => {
        if (!next) mutation.reset()
        onOpenChange(next)
      }}
      onSubmit={submit}
      open={open}
      pending={pending}
      submitLabel={
        pending
          ? "Saving…"
          : template
            ? "Save template"
            : onUrlStep
              ? "Next"
              : !newRelease
                ? "Add template"
                : !onReleaseStep
                  ? "Next"
                  : existingForDraft
                    ? "Add template"
                    : "Create release and template"
      }
      title={
        template
          ? `Edit ${template.name}`
          : onReleaseStep
            ? "Confirm release"
            : onUrlStep
              ? "Add from cloud image"
              : fromImage
                ? "Check the details"
                : "Add template"
      }
    >
      {onUrlStep ? (
        imageUrlField()
      ) : onReleaseStep ? (
        <TemplateReleaseStep
          categories={categories}
          draft={draft}
          families={families}
          onChange={setDraft}
          releases={releases}
          resolved={resolved}
        />
      ) : (
        detailsFields()
      )}
    </FormDialog>
  )
}
