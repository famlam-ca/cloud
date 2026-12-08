"use client"

import * as React from "react"

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"

/**
 * Controlled confirmation for admin actions. Pass `confirmText` for the
 * destructive ones: the button stays disabled until it is typed exactly.
 */
export function ConfirmDialog({
  children,
  confirmLabel,
  confirmText,
  description,
  destructive = false,
  onConfirm,
  onOpenChange,
  open,
  pending = false,
  title,
}: {
  children?: React.ReactNode
  confirmLabel: string
  confirmText?: string
  description: React.ReactNode
  destructive?: boolean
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
    <AlertDialog
      onOpenChange={(next) => {
        if (pending) return
        if (next) setTyped("")
        onOpenChange(next)
      }}
      open={open}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        {children}
        {confirmText ? (
          <Field>
            <FieldLabel htmlFor={inputId}>
              Type <span className="font-mono">{confirmText}</span> to confirm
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
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
          <Button
            disabled={!matches || pending}
            onClick={onConfirm}
            variant={destructive ? "destructive" : "default"}
          >
            {pending ? <Spinner /> : null}
            {confirmLabel}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
