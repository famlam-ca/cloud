"use client"

import { IconUpload } from "@tabler/icons-react"
import { cn } from "cn"
import * as React from "react"

import { SearchableSelect } from "@/components/searchable-select"
import { Button } from "@/components/ui/button"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@/components/ui/field"
import { Spinner } from "@/components/ui/spinner"
import { api } from "@/lib/api/client"
import {
  CATALOG_GLYPHS,
  CATALOG_IMAGE_MAX_BYTES,
  CATALOG_LOGOS,
} from "@/modules/catalog/schemas/icon"
import type { CatalogIconComponent } from "@/modules/catalog/ui/catalog-icon"
import { CatalogIcon } from "@/modules/catalog/ui/catalog-icon"

const DEFAULT = "default"

type IconItem = {
  group: string
  keywords?: readonly string[]
  label: string
  value: string
}

type RegistryEntry = {
  group: string
  keywords?: readonly string[]
  label: string
}

const GLYPH_ITEMS: IconItem[] = Object.entries(
  CATALOG_GLYPHS as Record<string, RegistryEntry>,
).map(([key, glyph]) => ({
  group: `Icon · ${glyph.group}`,
  keywords: [key, glyph.group, ...(glyph.keywords ?? [])],
  label: glyph.label,
  value: `glyph:${key}`,
}))

const LOGO_ITEMS: IconItem[] = Object.entries(
  CATALOG_LOGOS as Record<string, RegistryEntry>,
).map(([key, logo]) => ({
  group: `Logo · ${logo.group}`,
  keywords: [key, logo.group, "logo", ...(logo.keywords ?? [])],
  label: logo.label,
  value: `logo:${key}`,
}))

function readAsBase64(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.addEventListener("load", () => {
      const result = reader.result
      if (typeof result !== "string") return reject(new Error("Unreadable"))
      resolve(result.slice(result.indexOf(",") + 1))
    })
    reader.addEventListener("error", () => reject(reader.error))
    reader.readAsDataURL(file)
  })
}

export function CatalogIconTile({
  className,
  fallback,
  tone = "muted",
  value,
}: {
  className?: string
  fallback: CatalogIconComponent
  tone?: "muted" | "primary"
  value: string | null
}) {
  return (
    <span
      className={cn(
        "flex size-9 shrink-0 items-center justify-center rounded-lg",
        tone === "primary" ? "bg-primary/10 text-primary" : "bg-muted",
        className,
      )}
    >
      <CatalogIcon className="size-5" fallback={fallback} value={value} />
    </span>
  )
}

export function CatalogIconField({
  defaultLabel = "Default",
  fallback,
  hint,
  id,
  onChange,
  prefer,
  tone,
  value,
}: {
  defaultLabel?: string
  fallback: CatalogIconComponent
  hint?: string
  id: string
  onChange: (value: string | null) => void
  prefer: "glyph" | "logo"
  tone?: "muted" | "primary"
  value: string | null
}) {
  const utils = api.useUtils()
  const fileInput = React.useRef<HTMLInputElement>(null)
  const [fileError, setFileError] = React.useState<string | null>(null)
  const { data: uploads = [] } = api.admin.catalogImage.list.useQuery()

  const upload = api.admin.catalogImage.upload.useMutation({
    async onSuccess(image) {
      onChange(image.icon)
      await utils.admin.catalogImage.list.invalidate()
    },
  })

  async function onFile(file: File | undefined) {
    setFileError(null)
    upload.reset()
    if (!file) return
    if (file.size > CATALOG_IMAGE_MAX_BYTES) {
      setFileError(
        `${file.name} is ${Math.ceil(file.size / 1024)} KB; icons can be at most ${CATALOG_IMAGE_MAX_BYTES / 1024} KB.`,
      )
      return
    }
    try {
      upload.mutate({ data: await readAsBase64(file), fileName: file.name })
    } catch {
      setFileError(`${file.name} couldn't be read.`)
    }
  }

  const items = React.useMemo(() => {
    const uploaded: IconItem[] = uploads.map((image) => ({
      group: "Uploaded",
      keywords: ["upload", "custom"],
      label: image.name,
      value: image.icon,
    }))
    const builtIn =
      prefer === "logo"
        ? [...LOGO_ITEMS, ...GLYPH_ITEMS]
        : [...GLYPH_ITEMS, ...LOGO_ITEMS]
    const all = [
      {
        group: "",
        keywords: ["none", "reset"],
        label: defaultLabel,
        value: DEFAULT,
      },
      ...uploaded,
      ...builtIn,
    ]
    if (value && !all.some((item) => item.value === value)) {
      all.splice(1, 0, { group: "Uploaded", label: "Uploaded icon", value })
    }
    return all
  }, [defaultLabel, prefer, uploads, value])

  const error = fileError ?? upload.error?.message

  function renderIcon(item: IconItem) {
    return (
      <CatalogIcon
        className="size-4"
        fallback={fallback}
        value={item.value === DEFAULT ? null : item.value}
      />
    )
  }

  return (
    <Field data-invalid={!!error || undefined}>
      <FieldLabel htmlFor={id}>Icon</FieldLabel>
      <div className="flex items-center gap-2">
        <CatalogIconTile fallback={fallback} tone={tone} value={value} />
        <SearchableSelect
          aria-invalid={!!error || undefined}
          className="min-w-0 flex-1"
          contentClassName="min-w-[max(var(--anchor-width),18rem)]"
          emptyMessage="No matching icons. Try a brand, a size or upload one."
          id={id}
          items={items}
          onValueChange={(next) => {
            upload.reset()
            setFileError(null)
            onChange(next === DEFAULT ? null : next)
          }}
          renderItem={(item) => (
            <span className="flex min-w-0 flex-1 items-center gap-2">
              {renderIcon(item)}
              <span className="truncate">{item.label}</span>
              {item.group ? (
                <span className="ml-auto shrink-0 pl-2 text-xs text-muted-foreground">
                  {item.group}
                </span>
              ) : null}
            </span>
          )}
          renderValue={(item) => (
            <>
              {renderIcon(item)}
              <span className="truncate">{item.label}</span>
            </>
          )}
          searchPlaceholder="Search icons and logos…"
          value={value ?? DEFAULT}
        />
        <Button
          disabled={upload.isPending}
          onClick={() => fileInput.current?.click()}
          type="button"
          variant="outline"
        >
          {upload.isPending ? <Spinner /> : <IconUpload />}
          <span className="max-sm:sr-only">
            {upload.isPending ? "Uploading…" : "Upload"}
          </span>
        </Button>
        <input
          accept=".svg,.png,.webp,image/svg+xml,image/png,image/webp"
          className="hidden"
          onChange={(e) => {
            void onFile(e.target.files?.[0])
            e.target.value = ""
          }}
          ref={fileInput}
          tabIndex={-1}
          type="file"
        />
      </div>
      {error ? (
        <FieldError>{error}</FieldError>
      ) : (
        <FieldDescription>
          {hint ? `${hint} ` : null}Search the built-in icons and logos, or
          upload an SVG, PNG or WebP (square, up to{" "}
          {CATALOG_IMAGE_MAX_BYTES / 1024} KB).
        </FieldDescription>
      )}
    </Field>
  )
}
