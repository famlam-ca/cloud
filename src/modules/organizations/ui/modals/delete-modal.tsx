"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { IconTrash } from "@tabler/icons-react"
import type { Organization } from "better-auth/plugins"
import { cn } from "cn"
import { useRouter } from "next/navigation"
import * as React from "react"
import { Controller, useForm } from "react-hook-form"
import type * as z from "zod"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  ResponsiveDialog,
  ResponsiveDialogCancel,
  ResponsiveDialogContent,
  ResponsiveDialogDescription,
  ResponsiveDialogFooter,
  ResponsiveDialogForm,
  ResponsiveDialogHeader,
  ResponsiveDialogTitle,
  ResponsiveDialogTrigger,
} from "@/components/ui/responsive-dialog"
import { Spinner } from "@/components/ui/spinner"
import { api } from "@/lib/api/client"
import { useSwitchOrganization } from "@/modules/organizations/hooks/use-switch-organization"
import { deleteOrganizationSchema } from "@/modules/organizations/schemas/organization"

type OrganizationSummary = Pick<Organization, "id">

interface DeleteOrgFormProps {
  isActive?: boolean
  onOpenChange?: (open: boolean) => void
  org: OrganizationSummary
}

export function DeleteOrgForm({
  isActive = false,
  onOpenChange,
  org,
}: DeleteOrgFormProps) {
  const router = useRouter()
  const utils = api.useUtils()
  const { switchToDefault } = useSwitchOrganization()

  const form = useForm<z.infer<typeof deleteOrganizationSchema>>({
    defaultValues: {
      id: org.id,
    },
    resolver: zodResolver(deleteOrganizationSchema),
  })

  const deleteOrganization = api.organization.delete.useMutation({
    async onSuccess() {
      if (isActive) {
        await switchToDefault()
      } else {
        await utils.organization.list.invalidate()
        router.refresh()
      }
      form.reset()
      onOpenChange?.(false)
    },
  })

  const isDisabled = form.formState.isSubmitting || deleteOrganization.isPending

  function onSubmit(data: z.infer<typeof deleteOrganizationSchema>) {
    if (isDisabled || data === org) return
    deleteOrganization.mutate(data)
  }

  return (
    <ResponsiveDialogForm onSubmit={form.handleSubmit(onSubmit)}>
      <Controller
        control={form.control}
        name="id"
        render={({ field }) => (
          <input {...field} type="hidden" value={field.value} />
        )}
      />

      {deleteOrganization.error && (
        <Alert variant="destructive">
          <AlertDescription>
            {deleteOrganization.error.message}
          </AlertDescription>
        </Alert>
      )}

      <ResponsiveDialogFooter>
        <ResponsiveDialogCancel disabled={isDisabled} type="button">
          Cancel
        </ResponsiveDialogCancel>
        <Button disabled={isDisabled} type="submit" variant="destructive">
          {deleteOrganization.isPending && <Spinner />}
          Delete <span className="hidden md:inline">Organization</span>
        </Button>
      </ResponsiveDialogFooter>
    </ResponsiveDialogForm>
  )
}

interface DeleteOrgModalProps {
  children?: React.ReactNode
  className?: string
  isActive?: boolean
  onOpenChange?: (open: boolean) => void
  open?: boolean
  org: OrganizationSummary
  render?: React.ReactElement
  showTrigger?: boolean
}

export function DeleteOrgModal({
  children,
  className,
  isActive,
  onOpenChange,
  open,
  org,
  render,
  showTrigger = true,
}: DeleteOrgModalProps) {
  function handleOpenChange(next: boolean) {
    onOpenChange?.(next)
  }

  return (
    <ResponsiveDialog onOpenChange={handleOpenChange} open={open}>
      {showTrigger && (
        <ResponsiveDialogTrigger
          className={cn(className)}
          onClick={() => onOpenChange?.(true)}
          render={render || <Button size="sm" variant="ghost" />}
        >
          {children ? (
            children
          ) : (
            <>
              <span className="flex size-5 items-center justify-center rounded bg-sidebar-primary text-sidebar-primary-foreground">
                <IconTrash />
              </span>
              <p className="text-sm text-muted-foreground">
                Delete Organization
              </p>
            </>
          )}
        </ResponsiveDialogTrigger>
      )}
      <ResponsiveDialogContent>
        <ResponsiveDialogHeader>
          <ResponsiveDialogTitle>Delete Organization</ResponsiveDialogTitle>
          <ResponsiveDialogDescription>
            Are you sure you want to delete this organization?
          </ResponsiveDialogDescription>
        </ResponsiveDialogHeader>
        <DeleteOrgForm
          isActive={isActive}
          onOpenChange={onOpenChange}
          org={org}
        />
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  )
}
