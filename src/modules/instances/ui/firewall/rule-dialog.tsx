"use client"

import { IconAlertTriangle, IconPlus } from "@tabler/icons-react"
import * as React from "react"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  ResponsiveDialog,
  ResponsiveDialogBody,
  ResponsiveDialogCancel,
  ResponsiveDialogContent,
  ResponsiveDialogDescription,
  ResponsiveDialogFooter,
  ResponsiveDialogForm,
  ResponsiveDialogHeader,
  ResponsiveDialogTitle,
} from "@/components/ui/responsive-dialog"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Spinner } from "@/components/ui/spinner"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { parsePortRange } from "@/modules/instances/helpers/firewall-port"
import { validateSourcePair } from "@/modules/instances/helpers/firewall-source"
import type {
  EditableFirewallRule,
  FirewallRuleFields,
} from "@/modules/instances/schemas/firewall-rule"
import {
  firewallRuleActionEnum,
  firewallRuleProtocolEnum,
  firewallRuleSourceTypeEnum,
} from "@/server/db/schema"

import {
  ACTION_LABELS,
  PROTOCOL_LABELS,
  SOURCE_LABELS,
  protocolHasPorts,
} from "./labels"

export type FirewallRuleInput = Omit<FirewallRuleFields, "enabled">

type Draft = {
  action: FirewallRuleFields["action"]
  comment: string
  portRange: string
  protocol: FirewallRuleFields["protocol"]
  sourceCidr: string
  sourceType: FirewallRuleFields["sourceType"]
}

type FieldErrors = Partial<Record<"portRange" | "sourceCidr", string>>

const NEW_RULE_DRAFT: Draft = {
  action: "ACCEPT",
  comment: "",
  portRange: "",
  protocol: "tcp",
  sourceCidr: "",
  sourceType: "any",
}

function draftFrom(rule: EditableFirewallRule | null | undefined): Draft {
  if (!rule) return NEW_RULE_DRAFT
  return {
    action: rule.action,
    comment: rule.comment ?? "",
    portRange: rule.portRange?.replaceAll(":", "-") ?? "",
    protocol: rule.protocol,
    sourceCidr: rule.sourceCidr ?? "",
    sourceType: rule.sourceType,
  }
}

/** Check the draft and turn it into the fields to save. */
function readDraft(
  draft: Draft,
): { errors: FieldErrors } | { fields: FirewallRuleInput } {
  const errors: FieldErrors = {}

  let portRange: string | null = null
  if (protocolHasPorts(draft.protocol)) {
    const parsed = parsePortRange(draft.portRange)
    if ("error" in parsed) errors.portRange = parsed.error
    else portRange = parsed.value
  }

  let sourceCidr: string | null = null
  if (draft.sourceType === "cidr") {
    const cidr = draft.sourceCidr.trim()
    const error = cidr
      ? validateSourcePair("cidr", cidr)
      : "Enter an address like 203.0.113.4 or a network like 203.0.113.0/24."
    if (error) errors.sourceCidr = error
    else sourceCidr = cidr
  }

  if (errors.portRange || errors.sourceCidr) return { errors }

  return {
    fields: {
      action: draft.action,
      comment: draft.comment.trim() || null,
      portRange,
      protocol: draft.protocol,
      sourceCidr,
      sourceType: draft.sourceType,
    },
  }
}

function changedFields(
  rule: EditableFirewallRule,
  fields: FirewallRuleInput,
): Partial<FirewallRuleInput> {
  const patch: Partial<FirewallRuleInput> = {}
  for (const key of Object.keys(fields) as (keyof FirewallRuleInput)[]) {
    if (fields[key] !== rule[key]) Object.assign(patch, { [key]: fields[key] })
  }
  return patch
}

function openToTheInternet(draft: Draft): string | null {
  if (draft.action !== "ACCEPT" || draft.sourceType !== "any") return null
  if (draft.protocol === "any" && !draft.portRange.trim()) {
    return "All traffic from the whole internet is let through. Limit the rule to a protocol and the ports you need, or to a known address."
  }
  if (
    draft.protocol !== "icmp" &&
    draft.protocol !== "any" &&
    !draft.portRange.trim()
  ) {
    return `Every ${PROTOCOL_LABELS[draft.protocol]} port is reachable from the whole internet. Limit the rule to the ports you need, or to a known address.`
  }
  return null
}

export function FirewallRuleDialog({
  onOpenChange,
  onSubmit,
  open,
  rule,
}: {
  onOpenChange: (open: boolean) => void
  onSubmit: (input: {
    changes: Partial<FirewallRuleInput>
    fields: FirewallRuleInput
  }) => Promise<unknown>
  open: boolean
  rule?: EditableFirewallRule | null
}) {
  const formId = React.useId()
  const isNew = !rule

  const [draft, setDraft] = React.useState(() => draftFrom(rule))
  const [errors, setErrors] = React.useState<FieldErrors>({})
  const [submitError, setSubmitError] = React.useState<string | null>(null)
  const [pending, setPending] = React.useState(false)

  const [wasOpen, setWasOpen] = React.useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) {
      setDraft(draftFrom(rule))
      setErrors({})
      setSubmitError(null)
      setPending(false)
    }
  }

  function set<K extends keyof Draft>(key: K, value: Draft[K]) {
    setDraft((prev) => ({ ...prev, [key]: value }))
    if (key === "portRange" || key === "sourceCidr") {
      setErrors((prev) => ({ ...prev, [key]: undefined }))
    }
  }

  async function handleSubmit(e: React.SyntheticEvent<HTMLFormElement>) {
    e.preventDefault()
    if (pending) return

    const result = readDraft(draft)
    if ("errors" in result) {
      setErrors(result.errors)
      return
    }

    const { fields } = result
    const changes = rule ? changedFields(rule, fields) : fields
    if (Object.keys(changes).length === 0) {
      onOpenChange(false)
      return
    }

    setSubmitError(null)
    setPending(true)
    try {
      await onSubmit({ changes, fields })
      onOpenChange(false)
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : String(err))
      setPending(false)
    }
  }

  const hasPorts = protocolHasPorts(draft.protocol)
  const warning = openToTheInternet(draft)

  return (
    <ResponsiveDialog
      onOpenChange={(next) => {
        if (!pending) onOpenChange(next)
      }}
      open={open}
    >
      <ResponsiveDialogContent desktopClassName="sm:max-w-lg">
        <ResponsiveDialogForm noValidate onSubmit={handleSubmit}>
          <ResponsiveDialogHeader>
            <ResponsiveDialogTitle>
              {isNew ? "Add a rule" : "Edit rule"}
            </ResponsiveDialogTitle>
            <ResponsiveDialogDescription>
              {isNew
                ? "New rules go to the bottom of the list. Drag them up to have them checked earlier."
                : "Changes are applied to the firewall when you save."}
            </ResponsiveDialogDescription>
          </ResponsiveDialogHeader>

          <ResponsiveDialogBody>
            <FieldGroup className="gap-5">
              <Field>
                <FieldLabel id={`${formId}-action`}>Action</FieldLabel>
                <ToggleGroup
                  aria-labelledby={`${formId}-action`}
                  className="w-full"
                  onValueChange={(value) => {
                    const next = value[0] as Draft["action"] | undefined
                    if (next) set("action", next)
                  }}
                  spacing={0}
                  value={[draft.action]}
                  variant="outline"
                >
                  {firewallRuleActionEnum.enumValues.map((action) => (
                    <ToggleGroupItem
                      className="flex-1"
                      key={action}
                      value={action}
                    >
                      {ACTION_LABELS[action]}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
              </Field>

              <Field>
                <FieldLabel id={`${formId}-protocol`}>Protocol</FieldLabel>
                <ToggleGroup
                  aria-labelledby={`${formId}-protocol`}
                  className="w-full"
                  onValueChange={(value) => {
                    const next = value[0] as Draft["protocol"] | undefined
                    if (next) set("protocol", next)
                  }}
                  spacing={0}
                  value={[draft.protocol]}
                  variant="outline"
                >
                  {firewallRuleProtocolEnum.enumValues.map((protocol) => (
                    <ToggleGroupItem
                      className="flex-1 px-2"
                      key={protocol}
                      value={protocol}
                    >
                      {PROTOCOL_LABELS[protocol]}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
              </Field>

              {hasPorts && (
                <Field data-invalid={!!errors.portRange}>
                  <FieldLabel htmlFor={`${formId}-ports`}>Ports</FieldLabel>
                  <Input
                    aria-invalid={!!errors.portRange}
                    autoComplete="off"
                    className="font-mono"
                    id={`${formId}-ports`}
                    inputMode="numeric"
                    onChange={(e) => set("portRange", e.target.value)}
                    placeholder={
                      draft.protocol === "any" ? "All traffic" : "All ports"
                    }
                    value={draft.portRange}
                  />
                  {errors.portRange ? (
                    <FieldError>{errors.portRange}</FieldError>
                  ) : (
                    <FieldDescription>
                      A port, a range or a list, like 22, 8000-8080 or 80,443.
                      {draft.protocol === "any"
                        ? " Ports apply to TCP and UDP. Leave empty for all traffic."
                        : " Leave empty for all ports."}
                    </FieldDescription>
                  )}
                </Field>
              )}

              <Field>
                <FieldLabel htmlFor={`${formId}-source`}>Source</FieldLabel>
                <Select
                  onValueChange={(value) => {
                    if (value) set("sourceType", value)
                  }}
                  value={draft.sourceType}
                >
                  <SelectTrigger className="w-full" id={`${formId}-source`}>
                    <SelectValue>
                      {(value: Draft["sourceType"] | null) =>
                        value ? SOURCE_LABELS[value].label : null
                      }
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {firewallRuleSourceTypeEnum.enumValues.map((type) => (
                      <SelectItem key={type} value={type}>
                        {SOURCE_LABELS[type].label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {draft.sourceType !== "cidr" && (
                  <FieldDescription>
                    {SOURCE_LABELS[draft.sourceType].description}.
                  </FieldDescription>
                )}
              </Field>

              {draft.sourceType === "cidr" && (
                <Field data-invalid={!!errors.sourceCidr}>
                  <FieldLabel htmlFor={`${formId}-cidr`}>
                    Address or network
                  </FieldLabel>
                  <Input
                    aria-invalid={!!errors.sourceCidr}
                    autoComplete="off"
                    className="font-mono"
                    id={`${formId}-cidr`}
                    onChange={(e) => set("sourceCidr", e.target.value)}
                    placeholder="203.0.113.0/24"
                    value={draft.sourceCidr}
                  />
                  {errors.sourceCidr ? (
                    <FieldError>{errors.sourceCidr}</FieldError>
                  ) : (
                    <FieldDescription>
                      One IPv4 address, or a network in CIDR notation.
                    </FieldDescription>
                  )}
                </Field>
              )}

              <Field>
                <FieldLabel htmlFor={`${formId}-comment`}>
                  Description
                  <span className="text-muted-foreground font-normal">
                    (optional)
                  </span>
                </FieldLabel>
                <Input
                  autoComplete="off"
                  id={`${formId}-comment`}
                  onChange={(e) => set("comment", e.target.value)}
                  placeholder="What the rule is for, e.g. Web server"
                  value={draft.comment}
                />
              </Field>

              {warning && (
                <Alert variant="warning">
                  <IconAlertTriangle />
                  <AlertTitle>Open to the internet</AlertTitle>
                  <AlertDescription>{warning}</AlertDescription>
                </Alert>
              )}

              {submitError && (
                <Alert variant="destructive">
                  <IconAlertTriangle />
                  <AlertTitle>
                    {isNew
                      ? "The rule was not added"
                      : "The rule was not saved"}
                  </AlertTitle>
                  <AlertDescription>{submitError}</AlertDescription>
                </Alert>
              )}
            </FieldGroup>
          </ResponsiveDialogBody>

          <ResponsiveDialogFooter>
            <ResponsiveDialogCancel disabled={pending} type="button">
              Cancel
            </ResponsiveDialogCancel>
            <Button disabled={pending} type="submit">
              {pending ? <Spinner /> : isNew && <IconPlus />}
              {pending
                ? isNew
                  ? "Adding…"
                  : "Saving…"
                : isNew
                  ? "Add rule"
                  : "Save"}
            </Button>
          </ResponsiveDialogFooter>
        </ResponsiveDialogForm>
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  )
}
