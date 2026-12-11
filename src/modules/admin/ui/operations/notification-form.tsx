"use client"

import { format } from "date-fns"
import * as React from "react"
import { toast } from "sonner"

import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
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

export type NotificationValues = {
  body: string
  endsAt: string
  expiresAt: string
  href: string
  publishedAt: string
  severity: Severity
  startsAt: string
  title: string
  type: NotificationType
  userId: string
}

/** `datetime-local` works in local time without a zone. */
export function toLocalInput(date: Date | string | null | undefined) {
  if (!date) return ""
  const d = typeof date === "string" ? new Date(date) : date
  return Number.isNaN(d.getTime()) ? "" : format(d, "yyyy-MM-dd'T'HH:mm")
}

function fromLocalInput(value: string) {
  return value ? new Date(value) : null
}

const EMPTY: NotificationValues = {
  body: "",
  endsAt: "",
  expiresAt: "",
  href: "",
  publishedAt: "",
  severity: "info",
  startsAt: "",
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

  const set = <K extends keyof NotificationValues>(
    key: K,
    value: NotificationValues[K],
  ) => setValues((prev) => ({ ...prev, [key]: value }))

  const onSuccess = async () => {
    toast.success(
      notification ? "Notification updated" : "Notification published",
    )
    onOpenChange(false)
    await Promise.all([
      utils.admin.notification.invalidate(),
      utils.admin.overview.invalidate(),
      utils.notification.invalidate(),
    ])
  }
  const onError = (error: { message: string }) => toast.error(error.message)
  const create = api.admin.notification.create.useMutation({
    onError,
    onSuccess,
  })
  const update = api.admin.notification.update.useMutation({
    onError,
    onSuccess,
  })

  function submit() {
    const payload = {
      body: values.body.trim() || null,
      endsAt: fromLocalInput(values.endsAt),
      expiresAt: fromLocalInput(values.expiresAt),
      href: values.href.trim() || null,
      publishedAt: fromLocalInput(values.publishedAt),
      severity: values.severity,
      startsAt: fromLocalInput(values.startsAt),
      title: values.title.trim(),
      type: values.type,
      userId: values.userId === EVERYONE ? null : values.userId,
    }
    if (notification) update.mutate({ id: notification.id, ...payload })
    else create.mutate(payload)
  }

  const recipient = users.find((u) => u.id === values.userId)

  return (
    <FormDialog
      canSubmit={values.title.trim() !== ""}
      description="Shows up in the bell for everyone, or for one person. Critical ones also get a banner until they expire."
      onOpenChange={onOpenChange}
      onSubmit={submit}
      open={open}
      pending={create.isPending || update.isPending}
      submitLabel={notification ? "Save" : "Publish"}
      title={notification ? "Edit notification" : "New notification"}
    >
      <div className="grid grid-cols-2 gap-4">
        <Field>
          <FieldLabel htmlFor={`${id}-type`}>Type</FieldLabel>
          <Select
            onValueChange={(v) => v && set("type", v)}
            value={values.type}
          >
            <SelectTrigger id={`${id}-type`}>
              <SelectValue>
                {TYPES.find((t) => t.value === values.type)?.label}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {TYPES.map((t) => (
                <SelectItem key={t.value} value={t.value}>
                  {t.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field>
          <FieldLabel htmlFor={`${id}-severity`}>Severity</FieldLabel>
          <Select
            onValueChange={(v) => v && set("severity", v)}
            value={values.severity}
          >
            <SelectTrigger id={`${id}-severity`}>
              <SelectValue>
                {
                  SEVERITIES.find(
                    (s) => s.value === values.severity,
                  )?.label.split(" ")[0]
                }
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {SEVERITIES.map((s) => (
                <SelectItem key={s.value} value={s.value}>
                  {s.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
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
        <Select
          onValueChange={(v) => set("userId", v ?? EVERYONE)}
          value={values.userId}
        >
          <SelectTrigger id={`${id}-audience`}>
            <SelectValue>
              {values.userId === EVERYONE
                ? "Everyone"
                : recipient
                  ? `${recipient.name} (${recipient.email})`
                  : "One user"}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={EVERYONE}>Everyone</SelectItem>
            {users.map((u) => (
              <SelectItem key={u.id} value={u.id}>
                {u.name} ({u.email})
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
      {values.type === "maintenance" ? (
        <div className="grid grid-cols-2 gap-4">
          <Field>
            <FieldLabel htmlFor={`${id}-starts`}>Maintenance starts</FieldLabel>
            <Input
              id={`${id}-starts`}
              onChange={(e) => set("startsAt", e.target.value)}
              type="datetime-local"
              value={values.startsAt}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor={`${id}-ends`}>Maintenance ends</FieldLabel>
            <Input
              id={`${id}-ends`}
              onChange={(e) => set("endsAt", e.target.value)}
              type="datetime-local"
              value={values.endsAt}
            />
          </Field>
        </div>
      ) : null}
      <div className="grid grid-cols-2 gap-4">
        <Field>
          <FieldLabel htmlFor={`${id}-published`}>Publish at</FieldLabel>
          <Input
            id={`${id}-published`}
            onChange={(e) => set("publishedAt", e.target.value)}
            type="datetime-local"
            value={values.publishedAt}
          />
          <FieldDescription>Empty means now.</FieldDescription>
        </Field>
        <Field>
          <FieldLabel htmlFor={`${id}-expires`}>Expires at</FieldLabel>
          <Input
            id={`${id}-expires`}
            onChange={(e) => set("expiresAt", e.target.value)}
            type="datetime-local"
            value={values.expiresAt}
          />
          <FieldDescription>Empty means it never expires.</FieldDescription>
        </Field>
      </div>
    </FormDialog>
  )
}
