"use client"

import { IconAlertTriangle } from "@tabler/icons-react"
import * as React from "react"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  ResponsiveDialog,
  ResponsiveDialogBody,
  ResponsiveDialogCancel,
  ResponsiveDialogContent,
  ResponsiveDialogDescription,
  ResponsiveDialogFooter,
  ResponsiveDialogHeader,
  ResponsiveDialogTitle,
} from "@/components/ui/responsive-dialog"
import { Spinner } from "@/components/ui/spinner"

export function ConfirmDialog({
  children,
  confirmDisabled = false,
  confirmLabel,
  confirmText,
  description,
  destructive = false,
  error,
  onConfirm,
  onOpenChange,
  open,
  pending = false,
  title,
}: {
  children?: React.ReactNode
  confirmDisabled?: boolean
  confirmLabel: string
  confirmText?: string
  description: React.ReactNode
  destructive?: boolean
  error?: string | null
  onConfirm: () => void
  onOpenChange: (open: boolean) => void
  open: boolean
  pending?: boolean
  title: string
}) {
  const inputId = React.useId()
  const [typed, setTyped] = React.useState("")
  const matches = !confirmText || typed === confirmText

  return (
    <ResponsiveDialog
      onOpenChange={(next) => {
        if (pending) return
        if (next) setTyped("")
        onOpenChange(next)
      }}
      open={open}
      variant="alert"
    >
      <ResponsiveDialogContent>
        <ResponsiveDialogHeader>
          <ResponsiveDialogTitle>{title}</ResponsiveDialogTitle>
          <ResponsiveDialogDescription>
            {description}
          </ResponsiveDialogDescription>
        </ResponsiveDialogHeader>
        {children || confirmText || error ? (
          <ResponsiveDialogBody className="flex flex-col gap-6">
            {children}
            {confirmText ? (
              <Field>
                <FieldLabel htmlFor={inputId}>
                  Type{" "}
                  <span className="font-mono normal-case">{confirmText}</span>{" "}
                  to confirm
                </FieldLabel>
                <Input
                  autoComplete="off"
                  id={inputId}
                  onChange={(e) => setTyped(e.target.value)}
                  value={typed}
                />
                <FieldDescription>This can&apos;t be undone.</FieldDescription>
              </Field>
            ) : null}
            {error ? (
              <Alert variant="destructive">
                <IconAlertTriangle />
                <AlertTitle>
                  Couldn&apos;t {confirmLabel.toLowerCase()}
                </AlertTitle>
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            ) : null}
          </ResponsiveDialogBody>
        ) : null}
        <ResponsiveDialogFooter>
          <ResponsiveDialogCancel disabled={pending}>
            Cancel
          </ResponsiveDialogCancel>
          <Button
            disabled={!matches || confirmDisabled || pending}
            onClick={onConfirm}
            variant={destructive ? "destructive" : "default"}
          >
            {pending ? <Spinner /> : null}
            {confirmLabel}
          </Button>
        </ResponsiveDialogFooter>
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  )
}
