"use client"

import { IconAlertTriangle } from "@tabler/icons-react"
import * as React from "react"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { FieldGroup } from "@/components/ui/field"
import {
  ResponsiveDialog,
  ResponsiveDialogBody,
  ResponsiveDialogContent,
  ResponsiveDialogDescription,
  ResponsiveDialogFooter,
  ResponsiveDialogForm,
  ResponsiveDialogHeader,
  ResponsiveDialogTitle,
} from "@/components/ui/responsive-dialog"
import { Spinner } from "@/components/ui/spinner"

export function FormDialog({
  canSubmit = true,
  children,
  description,
  error,
  onBack,
  onOpenChange,
  onSubmit,
  open,
  pending,
  submitLabel,
  title,
}: {
  canSubmit?: boolean
  children: React.ReactNode
  description: string
  error?: string | null
  onBack?: () => void
  onOpenChange: (open: boolean) => void
  onSubmit: () => void
  open: boolean
  pending: boolean
  submitLabel: string
  title: string
}) {
  return (
    <ResponsiveDialog
      onOpenChange={(next) => {
        if (!pending) onOpenChange(next)
      }}
      open={open}
    >
      <ResponsiveDialogContent size="lg">
        <ResponsiveDialogForm
          onSubmit={(e) => {
            e.preventDefault()
            if (canSubmit && !pending) onSubmit()
          }}
        >
          <ResponsiveDialogHeader>
            <ResponsiveDialogTitle>{title}</ResponsiveDialogTitle>
            <ResponsiveDialogDescription>
              {description}
            </ResponsiveDialogDescription>
          </ResponsiveDialogHeader>
          <ResponsiveDialogBody>
            <FieldGroup>
              {children}
              {error ? (
                <Alert variant="destructive">
                  <IconAlertTriangle />
                  <AlertTitle>Couldn&apos;t save</AlertTitle>
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              ) : null}
            </FieldGroup>
          </ResponsiveDialogBody>
          <ResponsiveDialogFooter>
            <Button
              disabled={pending}
              onClick={() => (onBack ? onBack() : onOpenChange(false))}
              type="button"
              variant="ghost"
            >
              {onBack ? "Back" : "Cancel"}
            </Button>
            <Button disabled={!canSubmit || pending} type="submit">
              {pending ? <Spinner /> : null}
              {submitLabel}
            </Button>
          </ResponsiveDialogFooter>
        </ResponsiveDialogForm>
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  )
}

export function toInt(value: string) {
  const n = Number.parseInt(value, 10)
  return Number.isFinite(n) ? n : 0
}

export function useChanged<T>(value: T) {
  const [previous, setPrevious] = React.useState(value)
  if (!Object.is(previous, value)) {
    setPrevious(value)
    return true
  }
  return false
}
