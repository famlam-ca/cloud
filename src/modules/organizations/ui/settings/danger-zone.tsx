"use client"

import { IconCircleCheck, IconCircleX, IconTrash } from "@tabler/icons-react"
import { cn } from "cn"
import type { Route } from "next"
import Link from "next/link"
import * as React from "react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  ResponsiveDialog,
  ResponsiveDialogBody,
  ResponsiveDialogCancel,
  ResponsiveDialogContent,
  ResponsiveDialogDescription,
  ResponsiveDialogFooter,
  ResponsiveDialogHeader,
  ResponsiveDialogMedia,
  ResponsiveDialogTitle,
  ResponsiveDialogTrigger,
} from "@/components/ui/responsive-dialog"
import { Spinner } from "@/components/ui/spinner"
import { plural } from "@/helpers/plural"
import { api } from "@/lib/api/client"
import { organizationPath } from "@/lib/organization-path"
import { useSwitchOrganization } from "@/modules/organizations/hooks/use-switch-organization"

interface Check {
  detail?: string
  done: boolean
  href: Route
  label: string
}

function ChecklistItem({ check }: { check: Check }) {
  const Icon = check.done ? IconCircleCheck : IconCircleX
  return (
    <li className="flex items-start gap-2 text-sm">
      <Icon
        aria-label={check.done ? "Done" : "Blocking"}
        className={cn(
          "mt-0.5 size-4 shrink-0",
          check.done ? "text-muted-foreground" : "text-destructive",
        )}
      />
      <div>
        {check.done ? (
          <span className="text-muted-foreground">{check.label}</span>
        ) : (
          <Link
            className="font-medium underline-offset-4 hover:underline"
            href={check.href}
          >
            {check.label}
          </Link>
        )}
        {!check.done && check.detail && (
          <p className="truncate text-muted-foreground" title={check.detail}>
            {check.detail}
          </p>
        )}
      </div>
    </li>
  )
}

export function OrgDangerZone() {
  const utils = api.useUtils()
  const [org] = api.organization.get.useSuspenseQuery()
  const [blockers] = api.organization.deletionBlockers.useSuspenseQuery()
  const { switchToDefault } = useSwitchOrganization()

  const [open, setOpen] = React.useState(false)
  const [confirmation, setConfirmation] = React.useState("")

  const remove = api.organization.delete.useMutation({
    onError() {
      // The checklist may be out of date; refresh it next to the error.
      void utils.organization.deletionBlockers.invalidate()
    },
    async onSuccess() {
      // This org was the active one, and the default can not be deleted, so
      // land in the default organization.
      await switchToDefault()
    },
  })

  const matches = confirmation.trim() === org.name
  const stranded = blockers.strandedMembers
  const checks: Check[] = [
    {
      done: !blockers.isActorDefault,
      href: "/u/settings",
      label: blockers.isActorDefault
        ? "This is your default organization, choose another one"
        : "Not your default organization",
    },
    {
      done: blockers.activeInstanceCount === 0,
      href: organizationPath(org.slug, "instances"),
      label:
        blockers.activeInstanceCount === 0
          ? "No active instances"
          : `${plural(blockers.activeInstanceCount, "active instance")} left`,
    },
    {
      detail: stranded.map((m) => m.name).join(", "),
      done: stranded.length === 0,
      href: organizationPath(org.slug, "members"),
      label:
        stranded.length === 0
          ? "Every member belongs to another organization"
          : `${plural(stranded.length, "member")} would have no organization left`,
    },
  ]
  const ready = checks.every((c) => c.done)

  return (
    <Card className="ring-destructive/30" size="sm">
      <CardHeader>
        <CardTitle className="text-destructive">Danger zone</CardTitle>
        <CardDescription>Actions here can not be undone.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <p className="font-medium">Delete this organization</p>
          <p className="max-w-prose text-sm text-muted-foreground">
            API keys, SSH keys, roles and activity are removed with it.
          </p>
          <ul className="flex flex-col gap-1.5 pt-2">
            {checks.map((check) => (
              <ChecklistItem check={check} key={check.href} />
            ))}
          </ul>
        </div>
        <ResponsiveDialog
          onOpenChange={(next) => {
            if (remove.isPending) return
            setOpen(next)
            if (!next) {
              setConfirmation("")
              remove.reset()
            }
          }}
          open={open}
          variant="alert"
        >
          <ResponsiveDialogTrigger
            render={
              <Button
                className="shrink-0"
                disabled={!ready}
                variant="destructive"
              />
            }
          >
            <IconTrash />
            Delete organization
          </ResponsiveDialogTrigger>
          <ResponsiveDialogContent>
            <ResponsiveDialogHeader>
              <ResponsiveDialogMedia variant="destructive">
                <IconTrash />
              </ResponsiveDialogMedia>
              <ResponsiveDialogTitle>Delete {org.name}?</ResponsiveDialogTitle>
              <ResponsiveDialogDescription>
                This permanently removes the organization for every member.
              </ResponsiveDialogDescription>
            </ResponsiveDialogHeader>
            <ResponsiveDialogBody>
              <Field>
                <FieldLabel htmlFor="confirm-org-name">
                  Type <span className="font-mono">{org.name}</span> to confirm
                </FieldLabel>
                <Input
                  autoComplete="off"
                  disabled={remove.isPending}
                  id="confirm-org-name"
                  onChange={(e) => setConfirmation(e.target.value)}
                  value={confirmation}
                />
              </Field>
              {remove.error && (
                <Alert className="mt-4" variant="destructive">
                  <AlertDescription>{remove.error.message}</AlertDescription>
                </Alert>
              )}
            </ResponsiveDialogBody>
            <ResponsiveDialogFooter>
              <ResponsiveDialogCancel disabled={remove.isPending}>
                Cancel
              </ResponsiveDialogCancel>
              <Button
                disabled={!matches || remove.isPending}
                onClick={() => remove.mutate({ id: org.id })}
                variant="destructive"
              >
                {remove.isPending && <Spinner />}
                {remove.isPending ? "Deleting…" : "Delete organization"}
              </Button>
            </ResponsiveDialogFooter>
          </ResponsiveDialogContent>
        </ResponsiveDialog>
      </CardContent>
    </Card>
  )
}
