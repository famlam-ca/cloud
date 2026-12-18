"use client"

import {
  IconAlertTriangle,
  IconLoader,
  IconPlugConnectedX,
} from "@tabler/icons-react"
import { formatDistanceToNow } from "date-fns"
import type { Route } from "next"
import Link from "next/link"
import { usePathname } from "next/navigation"

import { ActionError } from "@/components/action-error"
import { PendingLabel } from "@/components/pending-label"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api/client"
import { organizationSlugFromPath } from "@/lib/organization-path"
import { formatInstanceStatus } from "@/modules/instances/helpers/status"
import { useSshStatus } from "@/modules/instances/hooks/use-ssh-status"
import type { Instance } from "@/modules/instances/schemas/instance"

/**
 * Why the user cannot connect over SSH right now, and what to do about it.
 * Shows nothing once SSH works. The alerts have no `role`: the status badge in
 * the page header announces changes.
 */
export function SshStatusAlert({ instance }: { instance: Instance }) {
  const { data, error, isFetching, refetch } = useSshStatus(instance)

  if (instance.status !== "running" || data?.status === "offline") {
    return (
      <Alert role={undefined}>
        <IconPlugConnectedX />
        <AlertTitle>
          {instance.status === "running"
            ? "The instance is shut down"
            : `Instance status: ${formatInstanceStatus(instance.status).toLowerCase()}`}
        </AlertTitle>
        <AlertDescription>
          You can connect over SSH once the instance is running.
        </AlertDescription>
      </Alert>
    )
  }

  const retry = (
    <Button
      disabled={isFetching}
      onClick={() => void refetch()}
      size="sm"
      type="button"
      variant="outline"
    >
      <PendingLabel pending={isFetching} pendingLabel="Checking…">
        Try again
      </PendingLabel>
    </Button>
  )

  if (error) {
    return (
      <ActionError
        error={error}
        note="You may still be able to connect."
        title="Couldn't check SSH"
      >
        {retry}
      </ActionError>
    )
  }

  if (data?.status === "starting") {
    return (
      <Alert role={undefined} variant="info">
        <IconLoader aria-hidden className="animate-spin" />
        <AlertTitle>Waiting for SSH</AlertTitle>
        <AlertDescription>
          {data.bootedAt &&
            `Booted ${formatDistanceToNow(data.bootedAt, { addSuffix: true })}. `}
          SSH usually takes about a minute to come up. This updates on its own.
        </AlertDescription>
      </Alert>
    )
  }

  if (data?.status === "unresponsive") {
    return (
      <Alert role={undefined} variant="warning">
        <IconAlertTriangle />
        <AlertTitle>SSH is not responding</AlertTitle>
        <AlertDescription className="flex flex-col items-start gap-2">
          <span>
            The instance is running, but nothing answers on port 22. The SSH
            server may have stopped or moved to another port. If you did not
            change it, try restarting the instance.
          </span>
          {retry}
        </AlertDescription>
      </Alert>
    )
  }

  return null
}

/**
 * Shown once SSH answers. Our check does not go through the organization's
 * firewall rules, so those can still keep the user out.
 */
export function SshFirewallHint({ instance }: { instance: Instance }) {
  const { data } = useSshStatus(instance)

  if (instance.status !== "running" || data?.status !== "ready") return null

  return (
    <p className="text-xs text-muted-foreground">
      Connection timing out? Check that the{" "}
      <FirewallLink instanceId={instance.id} /> allows port 22 from your
      address.
    </p>
  )
}

function FirewallLink({ instanceId }: { instanceId: string }) {
  const pathname = usePathname()
  const slug = pathname ? organizationSlugFromPath(pathname) : undefined
  const { data: access } = api.access.forInstance.useQuery({ instanceId })

  if (!slug || !access?.permissions.includes("firewall:read")) return "firewall"

  return (
    <Link
      className="text-primary underline-offset-4 hover:underline"
      href={`/orgs/${slug}/instances/${instanceId}/firewall` as Route}
    >
      firewall
    </Link>
  )
}
