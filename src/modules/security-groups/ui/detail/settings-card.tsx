"use client"

import { IconCheck } from "@tabler/icons-react"
import * as React from "react"

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import { api } from "@/lib/api/client"
import {
  SECURITY_GROUP_DESCRIPTION_MAX,
  SECURITY_GROUP_NAME_MAX,
  securityGroupDescriptionSchema,
  securityGroupNameSchema,
} from "@/modules/security-groups/schemas/security-group"

type FieldName = "description" | "name"

export function SecurityGroupSettingsCard({
  securityGroupId,
}: {
  securityGroupId: string
}) {
  const utils = api.useUtils()
  const [group] = api.securityGroup.get.useSuspenseQuery({
    id: securityGroupId,
  })

  const [draft, setDraft] = React.useState({
    description: group.description ?? "",
    name: group.name,
  })
  const [errors, setErrors] = React.useState<
    Partial<Record<FieldName, string>>
  >({})
  const [saved, setSaved] = React.useState<FieldName | null>(null)

  React.useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect
    setDraft({ description: group.description ?? "", name: group.name })
  }, [group.description, group.name])

  React.useEffect(() => {
    if (!saved) return
    const timer = setTimeout(() => setSaved(null), 2000)
    return () => clearTimeout(timer)
  }, [saved])

  const update = api.securityGroup.update.useMutation({
    onError(error, input) {
      const field: FieldName = input.name !== undefined ? "name" : "description"
      setErrors((prev) => ({ ...prev, [field]: error.message }))
    },
    onSuccess(updated, input) {
      utils.securityGroup.get.setData({ id: securityGroupId }, updated)
      void utils.securityGroup.list.invalidate()
      setSaved(input.name !== undefined ? "name" : "description")
    },
  })

  function commit(field: FieldName) {
    const schema =
      field === "name"
        ? securityGroupNameSchema
        : securityGroupDescriptionSchema
    const parsed = schema.safeParse(draft[field])
    if (!parsed.success) {
      setErrors((prev) => ({
        ...prev,
        [field]: parsed.error.issues[0]?.message,
      }))
      return
    }

    const current = field === "name" ? group.name : (group.description ?? "")
    setErrors((prev) => ({ ...prev, [field]: undefined }))
    if (parsed.data === current) {
      setDraft((prev) => ({ ...prev, [field]: current }))
      return
    }

    update.mutate(
      field === "name"
        ? { id: securityGroupId, name: parsed.data }
        : { description: parsed.data || null, id: securityGroupId },
    )
  }

  function status(field: FieldName) {
    const pendingField =
      update.isPending &&
      (update.variables?.name !== undefined ? "name" : "description")
    if (pendingField === field) {
      return (
        <span className="text-muted-foreground inline-flex items-center gap-1 text-xs">
          <Spinner className="size-3" /> Saving…
        </span>
      )
    }
    if (saved === field) {
      return (
        <span className="text-muted-foreground inline-flex items-center gap-1 text-xs">
          <IconCheck className="size-3" /> Saved
        </span>
      )
    }
    return null
  }

  return (
    <Card size="sm">
      <CardHeader>
        <CardTitle>Details</CardTitle>
        <CardDescription>
          Changes save when you leave the field or press Enter.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <FieldGroup>
          <Field data-invalid={!!errors.name}>
            <div className="flex items-center justify-between gap-2">
              <FieldLabel htmlFor="security-group-name">
                Name<span className="text-destructive -ml-1.5 -mt-1">*</span>
              </FieldLabel>
              {status("name")}
            </div>
            <Input
              aria-invalid={!!errors.name}
              id="security-group-name"
              maxLength={SECURITY_GROUP_NAME_MAX}
              onBlur={() => commit("name")}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, name: e.target.value }))
              }
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault()
                  commit("name")
                }
              }}
              value={draft.name}
            />
            {errors.name && <FieldError>{errors.name}</FieldError>}
          </Field>
          <Field data-invalid={!!errors.description}>
            <div className="flex items-center justify-between gap-2">
              <FieldLabel htmlFor="security-group-description">
                Description
              </FieldLabel>
              {status("description")}
            </div>
            <Textarea
              aria-invalid={!!errors.description}
              className="resize-none"
              id="security-group-description"
              maxLength={SECURITY_GROUP_DESCRIPTION_MAX}
              onBlur={() => commit("description")}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, description: e.target.value }))
              }
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault()
                  commit("description")
                }
              }}
              placeholder="What this group allows or blocks"
              rows={3}
              value={draft.description}
            />
            {errors.description ? (
              <FieldError>{errors.description}</FieldError>
            ) : null}
          </Field>
        </FieldGroup>
      </CardContent>
    </Card>
  )
}
