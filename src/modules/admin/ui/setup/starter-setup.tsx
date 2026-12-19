"use client"

import { IconRocket } from "@tabler/icons-react"
import * as React from "react"

import { QueryError } from "@/components/query-error"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  ResponsiveDialog,
  ResponsiveDialogBody,
  ResponsiveDialogContent,
  ResponsiveDialogDescription,
  ResponsiveDialogHeader,
  ResponsiveDialogTitle,
} from "@/components/ui/responsive-dialog"
import { Skeleton } from "@/components/ui/skeleton"
import { api } from "@/lib/api/client"

import type { StarterSeedResult } from "../../schemas/starter"
import { StarterForm } from "./starter-form"
import { StarterResult } from "./starter-result"

export function StarterSetup() {
  const [{ needed }] = api.admin.setup.status.useSuspenseQuery()
  const [open, setOpen] = React.useState(false)

  if (!needed && !open) return null

  return (
    <>
      {needed ? (
        <Alert variant="info">
          <IconRocket />
          <AlertTitle>Finish setting up the platform</AlertTitle>
          <AlertDescription className="flex flex-col items-start gap-3">
            <div>
              There are no OS templates or resource plans yet, so members
              can&apos;t create instances. Add Ubuntu and Debian templates, a
              set of plans and the cloud network in one step.
            </div>
            <Button onClick={() => setOpen(true)} size="sm">
              Set up platform
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}
      <StarterDialog onOpenChange={setOpen} open={open} />
    </>
  )
}

function StarterDialog({
  onOpenChange,
  open,
}: {
  onOpenChange: (open: boolean) => void
  open: boolean
}) {
  const context = api.admin.setup.starter.useQuery(undefined, {
    enabled: open,
    refetchOnWindowFocus: false,
    retry: false,
  })
  const [done, setDone] = React.useState<{
    node: string
    pool: string
    result: StarterSeedResult
    vlanId: number
  } | null>(null)

  function close() {
    onOpenChange(false)
  }

  let content: React.ReactNode
  if (done) {
    content = (
      <StarterResult
        node={done.node}
        onClose={close}
        pool={done.pool}
        result={done.result}
        vlanId={done.vlanId}
      />
    )
  } else if (context.data) {
    const { node, pool } = context.data.proxmox
    const { vlanId } = context.data.network
    content = (
      <StarterForm
        context={context.data}
        onCancel={close}
        onSeeded={(result) => setDone({ node, pool, result, vlanId })}
      />
    )
  } else {
    content = (
      <>
        <ResponsiveDialogHeader>
          <ResponsiveDialogTitle>Set up the platform</ResponsiveDialogTitle>
          <ResponsiveDialogDescription>
            Checking Proxmox and OPNsense…
          </ResponsiveDialogDescription>
        </ResponsiveDialogHeader>
        <ResponsiveDialogBody className="flex flex-col gap-4">
          {context.error ? (
            <QueryError
              message={context.error.message}
              onRetry={() => void context.refetch()}
            />
          ) : (
            <>
              <Skeleton className="h-28" />
              <Skeleton className="h-28" />
              <Skeleton className="h-36" />
            </>
          )}
        </ResponsiveDialogBody>
      </>
    )
  }

  return (
    <ResponsiveDialog onOpenChange={onOpenChange} open={open}>
      <ResponsiveDialogContent size="xl">{content}</ResponsiveDialogContent>
    </ResponsiveDialog>
  )
}
