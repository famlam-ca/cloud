"use client"

import type { Icon } from "@tabler/icons-react"
import {
  IconCheck,
  IconChevronRight,
  IconKey,
  IconServer2,
  IconUserPlus,
  IconX,
} from "@tabler/icons-react"
import { cn } from "cn"
import type { Route } from "next"
import Link from "next/link"
import { useState } from "react"

import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { api } from "@/lib/api/client"
import { organizationPath } from "@/lib/organization-path"
import {
  GETTING_STARTED_DISMISSED_MAX_AGE,
  gettingStartedDismissedCookie,
} from "@/modules/organizations/helpers/overview"

interface Step {
  description: string
  done: boolean
  href: Route
  icon: Icon
  title: string
}

/**
 * First-run checklist. Only lists steps the caller is allowed to do and
 * disappears once they are all done or the user dismisses it (remembered per
 * organization in a cookie the overview page reads).
 */
export function GettingStarted({
  organizationId,
  slug,
}: {
  organizationId: string
  slug: string
}) {
  const [dismissed, setDismissed] = useState(false)
  const [summary] = api.organization.resourceSummary.useSuspenseQuery()
  const [orgAccess] = api.access.forOrg.useSuspenseQuery()
  const has = (permission: string) => orgAccess.permissions.includes(permission)

  const steps: Step[] = []

  if (has("sshKey:create") && summary.sshKeyCount !== null) {
    steps.push({
      description: "Instances use it so you can log in without a password.",
      done: summary.sshKeyCount > 0,
      href: `${organizationPath(slug, "ssh-keys")}?new=generate` as Route,
      icon: IconKey,
      title: "Add an SSH key",
    })
  }
  if (
    has("instance:create") &&
    has("sshKey:read") &&
    summary.instanceCount !== null
  ) {
    steps.push({
      description: "Pick an operating system and a size, and you're live.",
      done: summary.instanceCount > 0,
      href: organizationPath(slug, "instances/create"),
      icon: IconServer2,
      title: "Launch your first instance",
    })
  }
  if (
    has("access:invite") &&
    has("access:read") &&
    summary.memberCount !== null
  ) {
    steps.push({
      description: "Bring in the people you build with.",
      done: summary.memberCount > 1,
      href: organizationPath(slug, "members"),
      icon: IconUserPlus,
      title: "Invite a teammate",
    })
  }

  const doneCount = steps.filter((step) => step.done).length
  if (dismissed || steps.length === 0 || doneCount === steps.length) {
    return null
  }

  function dismiss() {
    document.cookie = `${gettingStartedDismissedCookie(organizationId)}=1; path=/; max-age=${GETTING_STARTED_DISMISSED_MAX_AGE}; samesite=lax`
    setDismissed(true)
  }

  const progress = Math.round((doneCount / steps.length) * 100)

  return (
    <Card className="from-primary/8 bg-linear-to-br to-transparent to-60% shadow-lg">
      <CardHeader>
        <CardTitle>Get started</CardTitle>
        <CardDescription>
          {doneCount} of {steps.length} done. A few steps to get the most out of
          your organization.
        </CardDescription>
        <CardAction>
          <Button
            aria-label="Dismiss getting started"
            onClick={dismiss}
            size="icon-sm"
            variant="ghost"
          >
            <IconX />
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Decorative: the description already says how far along it is. */}
        <div
          aria-hidden
          className="bg-muted h-1.5 overflow-hidden rounded-full"
        >
          <div
            className="bg-primary h-full rounded-full transition-[width]"
            style={{ width: `${progress}%` }}
          />
        </div>
        <ol className="grid gap-2 md:grid-cols-3">
          {steps.map((step) => {
            const StepIcon = step.done ? IconCheck : step.icon
            return (
              <li key={step.title}>
                <Link
                  aria-disabled={step.done}
                  className={cn(
                    "group/step bg-card flex h-full items-start gap-3 rounded-lg border p-3 transition-colors",
                    step.done
                      ? "pointer-events-none opacity-60"
                      : "hover:border-primary/40",
                  )}
                  href={step.href}
                  tabIndex={step.done ? -1 : undefined}
                >
                  <span
                    className={cn(
                      "flex size-8 shrink-0 items-center justify-center rounded-full",
                      step.done
                        ? "bg-primary text-primary-foreground"
                        : "bg-primary/10 text-primary",
                    )}
                  >
                    <StepIcon className="size-4" />
                  </span>
                  <span className="flex-1">
                    <span
                      className={cn(
                        "block font-medium",
                        step.done && "line-through",
                      )}
                    >
                      {step.title}
                    </span>
                    <span className="text-muted-foreground block text-xs leading-relaxed">
                      {step.description}
                    </span>
                  </span>
                  {!step.done && (
                    <IconChevronRight className="text-muted-foreground mt-1 size-4 shrink-0 transition-transform group-hover/step:translate-x-0.5" />
                  )}
                </Link>
              </li>
            )
          })}
        </ol>
      </CardContent>
    </Card>
  )
}
