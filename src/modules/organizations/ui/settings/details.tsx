"use client"

import { IconCheck, IconCopy } from "@tabler/icons-react"
import type { Route } from "next"
import Link from "next/link"
import type * as React from "react"

import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { useCopyToClipboard } from "@/hooks/use-copy-to-clipboard"
import { api } from "@/lib/api/client"
import { organizationPath } from "@/lib/organization-path"
import { formatDate } from "@/modules/account/helpers/format"

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 py-2.5 first:pt-0 last:pb-0">
      <dt className="text-muted-foreground shrink-0 text-sm">{label}</dt>
      <dd className="min-w-0 text-right text-sm font-medium">{value}</dd>
    </div>
  )
}

function CountLink({ count, href }: { count: number; href: Route }) {
  return (
    <Link
      className="hover:text-primary underline-offset-4 hover:underline"
      href={href}
    >
      {count}
    </Link>
  )
}

export function OrgDetails() {
  const [org] = api.organization.get.useSuspenseQuery()
  const [account] = api.account.me.useSuspenseQuery()
  const [summary] = api.organization.resourceSummary.useSuspenseQuery()
  const { copyToClipboard, isCopied } = useCopyToClipboard()

  const membership = account.memberships.find((m) => m.id === org.id)

  return (
    <Card size="sm">
      <CardHeader>
        <CardTitle>Details</CardTitle>
      </CardHeader>
      <CardContent>
        <dl className="divide-y">
          <Row
            label="ID"
            value={
              <span className="flex min-w-0 items-center justify-end gap-1">
                <span className="truncate font-mono text-xs" title={org.id}>
                  {org.id}
                </span>
                <Button
                  aria-label="Copy organization ID"
                  className="shrink-0"
                  onClick={() => void copyToClipboard(org.id)}
                  size="icon-xs"
                  variant="ghost"
                >
                  {isCopied ? <IconCheck /> : <IconCopy />}
                </Button>
              </span>
            }
          />
          <Row label="Created" value={formatDate(org.createdAt)} />
          {membership && (
            <>
              <Row label="Your role" value={membership.role} />
              <Row label="Joined" value={formatDate(membership.joinedAt)} />
            </>
          )}
          {summary.memberCount !== null && (
            <Row
              label="Members"
              value={
                <CountLink
                  count={summary.memberCount}
                  href={organizationPath(org.slug, "members")}
                />
              }
            />
          )}
          {summary.instanceCount !== null && (
            <Row
              label="Instances"
              value={
                <CountLink
                  count={summary.instanceCount}
                  href={organizationPath(org.slug, "instances")}
                />
              }
            />
          )}
        </dl>
      </CardContent>
    </Card>
  )
}
