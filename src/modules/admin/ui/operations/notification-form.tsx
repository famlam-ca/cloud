"use client"

import * as React from "react"

import {
  DateTimePicker,
  EXPIRY_PRESETS,
  SCHEDULE_PRESETS,
} from "@/components/date-time-picker"
import { SearchableSelect } from "@/components/searchable-select"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { api } from "@/lib/api/client"

import { FormDialog, useChanged } from "../shared/form-dialog"

const TYPES = [
  { label: "Announcement", value: "announcement" },
  { label: "Maintenance", value: "maintenance" },
  { label: "Release", value: "release" },
  { label: "Security", value: "security" },
] as const

const SEVERITIES = [
  { label: "Info", value: "info" },
  { label: "Warning", value: "warning" },
  { label: "Critical (also shows a banner)", value: "critical" },
] as const

const EVERYONE = "__everyone__"

type NotificationType = (typeof TYPES)[number]["value"]
type Severity = (typeof SEVERITIES)[number]["value"]

type DateKey = "endsAt" | "expiresAt" | "publishedAt" | "startsAt"

export type NotificationValues = {
  body: string
  endsAt: Date | null
  expiresAt: Date | null
  href: string
  publishedAt: Date | null
  severity: Severity
  startsAt: Date | null
  title: string
  type: NotificationType
  userId: string
}

export function toDate(value: Date | string | null | undefined) {
  if (!value) return null
  const date = typeof value === "string" ? new Date(value) : value
  return Number.isNaN(date.getTime()) ? null : date
}

const EMPTY: NotificationValues = {
  body: "",
  endsAt: null,
  expiresAt: null,
  href: "",
  publishedAt: null,
  severity: "info",
  startsAt: null,
  title: "",
  type: "announcement",
  userId: EVERYONE,
}

export function NotificationFormDialog({
  notification,
  onOpenChange,
  open,
}: {
  notification?: NotificationValues & { id: string }
  onOpenChange: (open: boolean) => void
  open: boolean
}) {
  const id = React.useId()
  const utils = api.useUtils()
  const { data: users = [] } = api.admin.user.list.useQuery(undefined, {
    enabled: open,
  })
  const [values, setValues] = React.useState<NotificationValues>(
    notification ?? EMPTY,
  )

  if (useChanged(open) && open) setValues(notification ?? EMPTY)

  const [invalidDates, setInvalidDates] = React.useState<
    Partial<Record<DateKey, boolean>>
  >({})

  const set = <K extends keyof NotificationValues>(
    key: K,
    value: NotificationValues[K],
  ) => setValues((prev) => ({ ...prev, [key]: value }))

  const dateField = (key: DateKey) => ({
    id: `${id}-${key}`,
    onChange: (value: Date | null) => set(key, value),
    onValidityChange: (valid: boolean) =>
      setInvalidDates((prev) => ({ ...prev, [key]: !valid })),
    value: values[key],
  })

  async function onSuccess() {
    onOpenChange(false)
    await Promise.all([
      utils.admin.notification.invalidate(),
      utils.admin.overview.invalidate(),
      utils.notification.invalidate(),
    ])
  }
  const create = api.admin.notification.create.useMutation({ onSuccess })
  const update = api.admin.notification.update.useMutation({ onSuccess })

  function handleOpenChange(next: boolean) {
    if (!next) {
      create.reset()
      update.reset()
    }
    onOpenChange(next)
  }

  function submit() {
    const payload = {
      body: values.body.trim() || null,
      endsAt: values.endsAt,
      expiresAt: values.expiresAt,
      href: values.href.trim() || null,
      publishedAt: values.publishedAt,
      severity: values.severity,
      startsAt: values.startsAt,
      title: values.title.trim(),
      type: values.type,
      userId: values.userId === EVERYONE ? null : values.userId,
    }
    if (notification) update.mutate({ id: notification.id, ...payload })
    else create.mutate(payload)
  }

  const audienceItems = React.useMemo(
    () => [
      { email: null, label: "Everyone", value: EVERYONE },
      ...users.map((u) => ({
        email: u.email,
        keywords: [u.email],
        label: u.name,
        value: u.id,
      })),
    ],
    [users],
  )

  return (
    <FormDialog
      canSubmit={
        values.title.trim() !== "" && !Object.values(invalidDates).some(Boolean)
      }
      description="Shows up in the bell for everyone, or for one person. Critical ones also get a banner until they expire."
      error={(create.error ?? update.error)?.message}
      onOpenChange={handleOpenChange}
      onSubmit={submit}
      open={open}
      pending={create.isPending || update.isPending}
      submitLabel={notification ? "Save" : "Publish"}
      title={notification ? "Edit notification" : "New notification"}
    >
      <div className="grid grid-cols-2 gap-4">
        <Field>
          <FieldLabel htmlFor={`${id}-type`}>Type</FieldLabel>
          <SearchableSelect
            emptyMessage="No matching types."
            id={`${id}-type`}
            items={TYPES}
            onValueChange={(v) => set("type", v)}
            searchPlaceholder="Search types…"
            value={values.type}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor={`${id}-severity`}>Severity</FieldLabel>
          <SearchableSelect
            emptyMessage="No matching severities."
            id={`${id}-severity`}
            items={SEVERITIES}
            onValueChange={(v) => set("severity", v)}
            renderValue={(s) => s.label.split(" ")[0]}
            searchPlaceholder="Search severities…"
            value={values.severity}
          />
        </Field>
      </div>
      <Field>
        <FieldLabel htmlFor={`${id}-title`}>Title</FieldLabel>
        <Input
          id={`${id}-title`}
          maxLength={120}
          onChange={(e) => set("title", e.target.value)}
          value={values.title}
        />
      </Field>
      <Field>
        <FieldLabel htmlFor={`${id}-body`}>Message</FieldLabel>
        <Textarea
          id={`${id}-body`}
          onChange={(e) => set("body", e.target.value)}
          rows={4}
          value={values.body}
        />
      </Field>
      <Field>
        <FieldLabel htmlFor={`${id}-href`}>Link</FieldLabel>
        <Input
          id={`${id}-href`}
          onChange={(e) => set("href", e.target.value)}
          placeholder="https://wiki.famlam.ca/… or /roadmap"
          value={values.href}
        />
      </Field>
      <Field>
        <FieldLabel htmlFor={`${id}-audience`}>Audience</FieldLabel>
        <SearchableSelect
          className="w-full"
          emptyMessage="No matching users."
          id={`${id}-audience`}
          items={audienceItems}
          onValueChange={(v) => set("userId", v)}
          placeholder="One user"
          renderItem={(item) =>
            item.email ? (
              <span className="flex min-w-0 flex-col">
                <span className="truncate">{item.label}</span>
                <span className="truncate text-xs text-muted-foreground">
                  {item.email}
                </span>
              </span>
            ) : (
              item.label
            )
          }
          renderValue={(item) =>
            item.email ? `${item.label} (${item.email})` : item.label
          }
          searchPlaceholder="Search by name or email…"
          value={values.userId}
        />
      </Field>
      {values.type === "maintenance" ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor={`${id}-startsAt`}>
              Maintenance starts
            </FieldLabel>
            <DateTimePicker
              {...dateField("startsAt")}
              placeholder="e.g. Saturday 10pm"
              presets={SCHEDULE_PRESETS}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor={`${id}-endsAt`}>Maintenance ends</FieldLabel>
            <DateTimePicker
              {...dateField("endsAt")}
              min={values.startsAt ?? undefined}
              placeholder="e.g. Sunday 2am"
              presets={SCHEDULE_PRESETS}
            />
          </Field>
        </div>
      ) : null}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field>
          <FieldLabel htmlFor={`${id}-publishedAt`}>Publish at</FieldLabel>
          <DateTimePicker
            {...dateField("publishedAt")}
            placeholder="Now"
            presets={SCHEDULE_PRESETS}
          />
          <FieldDescription>Empty means now.</FieldDescription>
        </Field>
        <Field>
          <FieldLabel htmlFor={`${id}-expiresAt`}>Expires at</FieldLabel>
          <DateTimePicker
            {...dateField("expiresAt")}
            min={values.publishedAt ?? undefined}
            placeholder="Never"
            presets={EXPIRY_PRESETS}
          />
          <FieldDescription>Empty means it never expires.</FieldDescription>
        </Field>
      </div>
    </FormDialog>
  )
}
