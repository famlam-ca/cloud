"use client"

import * as React from "react"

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

/** Create/edit dialog shell: fields go in `children`. */
export function FormDialog({
  canSubmit = true,
  children,
  description,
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
            <FieldGroup>{children}</FieldGroup>
          </ResponsiveDialogBody>
          <ResponsiveDialogFooter>
            <Button
              disabled={pending}
              onClick={() => onOpenChange(false)}
              type="button"
              variant="ghost"
            >
              Cancel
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

/** Number input value that tolerates an empty field while typing. */
export function toInt(value: string) {
  const n = Number.parseInt(value, 10)
  return Number.isFinite(n) ? n : 0
}

/**
 * True on the render where `value` changed, so a form can reset its state
 * from props while rendering instead of in an effect (React's "adjusting
 * state when a prop changes" pattern).
 */
export function useChanged<T>(value: T) {
  const [previous, setPrevious] = React.useState(value)
  if (!Object.is(previous, value)) {
    setPrevious(value)
    return true
  }
  return false
}
