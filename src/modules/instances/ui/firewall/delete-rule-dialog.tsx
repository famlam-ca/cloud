"use client"

import { IconAlertTriangle, IconTrash } from "@tabler/icons-react"
import * as React from "react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import {
  ResponsiveDialog,
  ResponsiveDialogAction,
  ResponsiveDialogBody,
  ResponsiveDialogCancel,
  ResponsiveDialogContent,
  ResponsiveDialogDescription,
  ResponsiveDialogFooter,
  ResponsiveDialogHeader,
  ResponsiveDialogMedia,
  ResponsiveDialogTitle,
} from "@/components/ui/responsive-dialog"
import { Spinner } from "@/components/ui/spinner"
import type { EditableFirewallRule } from "@/modules/instances/schemas/firewall-rule"

import { ACTION_LABELS, describeSource, describeTraffic } from "./labels"

export function DeleteFirewallRuleDialog({
  onConfirm,
  onOpenChange,
  open,
  rule,
}: {
  onConfirm: (rule: EditableFirewallRule) => Promise<unknown>
  onOpenChange: (open: boolean) => void
  open: boolean
  rule: EditableFirewallRule | null
}) {
  const [pending, setPending] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  const [wasOpen, setWasOpen] = React.useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) {
      setPending(false)
      setError(null)
    }
  }

  async function confirm() {
    if (!rule || pending) return
    setError(null)
    setPending(true)
    try {
      await onConfirm(rule)
      onOpenChange(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
      setPending(false)
    }
  }

  const summary = rule
    ? `${ACTION_LABELS[rule.action]} ${describeTraffic(rule)} from ${describeSource(rule)}`
    : ""

  return (
    <ResponsiveDialog
      onOpenChange={(next) => {
        if (!pending) onOpenChange(next)
      }}
      open={open}
      variant="alert"
    >
      <ResponsiveDialogContent>
        <ResponsiveDialogHeader>
          <ResponsiveDialogMedia variant="destructive">
            <IconTrash />
          </ResponsiveDialogMedia>
          <ResponsiveDialogTitle>Delete this rule?</ResponsiveDialogTitle>
          <ResponsiveDialogDescription>
            <span className="text-foreground font-medium">{summary}</span>
            {rule?.comment ? ` (${rule.comment})` : ""}. Traffic it matched is
            then decided by the rules below it.
          </ResponsiveDialogDescription>
        </ResponsiveDialogHeader>
        {error && (
          <ResponsiveDialogBody>
            <Alert variant="destructive">
              <IconAlertTriangle />
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          </ResponsiveDialogBody>
        )}
        <ResponsiveDialogFooter>
          <ResponsiveDialogCancel disabled={pending}>
            Cancel
          </ResponsiveDialogCancel>
          <ResponsiveDialogAction
            disabled={pending}
            onClick={() => void confirm()}
            variant="destructive"
          >
            {pending && <Spinner />}
            {pending ? "Deleting…" : "Delete rule"}
          </ResponsiveDialogAction>
        </ResponsiveDialogFooter>
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  )
}
