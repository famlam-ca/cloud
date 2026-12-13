"use client"

import {
  IconBuilding,
  IconExternalLink,
  IconLock,
  IconStarFilled,
} from "@tabler/icons-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { Spinner } from "@/components/ui/spinner"
import { api } from "@/lib/api/client"
import { formatDate, providerLabel } from "@/modules/account/helpers/format"
import { useSwitchOrganization } from "@/modules/organizations/hooks/use-switch-organization"

import { DetailRows } from "./detail-rows"

export function AccountOverview() {
  const [account] = api.account.me.useSuspenseQuery()
  const { memberships, signIn, user } = account
  const { error, pendingSlug, switchTo } = useSwitchOrganization()

  return (
    <div className="grid gap-6 xl:grid-cols-2">
      <Card size="sm">
        <CardHeader>
          <CardTitle>Profile</CardTitle>
          <CardDescription>
            Read-only. Your profile comes from the HHN directory and is
            refreshed every time you sign in.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <DetailRows
            items={[
              { label: "Name", value: user.name },
              { label: "Email", value: user.email },
              {
                label: "Platform role",
                value: user.isPlatformAdmin ? (
                  <Badge>Platform admin</Badge>
                ) : (
                  "User"
                ),
              },
              {
                label: "Sign-in",
                value: signIn
                  ? `${providerLabel(signIn.provider)}, linked ${formatDate(signIn.linkedAt)}`
                  : "Not linked",
              },
              {
                label: "Member since",
                value: (
                  <time suppressHydrationWarning>
                    {formatDate(user.createdAt)}
                  </time>
                ),
              },
              {
                label: "User ID",
                value: <span className="font-mono text-xs">{user.id}</span>,
              },
            ]}
          />
        </CardContent>
        <CardFooter className="flex flex-col items-start gap-3 border-t bg-muted/40 py-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="flex items-center gap-2 text-xs text-muted-foreground">
            <IconLock className="size-3.5 shrink-0" />
            Name, email, password and MFA are managed in the directory.
          </p>
          {account.directoryUrl && (
            <Button
              nativeButton={false}
              render={
                <a
                  aria-label="Manage in directory"
                  href={account.directoryUrl}
                  rel="noopener noreferrer"
                  target="_blank"
                />
              }
              size="sm"
              variant="outline"
            >
              Manage in directory
              <IconExternalLink />
            </Button>
          )}
        </CardFooter>
      </Card>

      <Card size="sm">
        <CardHeader>
          <CardTitle>Organizations</CardTitle>
          <CardDescription>
            Where you are a member and the role you hold there.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
          {memberships.length === 0 ? (
            <Empty className="border border-dashed bg-muted/40 py-12">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <IconBuilding />
                </EmptyMedia>
                <EmptyTitle>No organizations</EmptyTitle>
                <EmptyDescription>
                  Accept an invitation to join an organization.
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <ul className="divide-y">
              {memberships.map((org) => (
                <li key={org.id}>
                  <button
                    className="-mx-2 flex w-[calc(100%+1rem)] items-center gap-3 rounded-lg px-2 py-3 text-left outline-none hover:bg-foreground/5 focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60"
                    disabled={pendingSlug !== null}
                    onClick={() => void switchTo(org.slug)}
                    type="button"
                  >
                    <Avatar>
                      <AvatarImage alt={org.name} src={org.logo || undefined} />
                      <AvatarFallback className="bg-primary/10 font-heading font-semibold text-primary uppercase">
                        {org.name.charAt(0)}
                      </AvatarFallback>
                    </Avatar>
                    <div className="flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate font-medium">{org.name}</span>
                        {org.isDefault && (
                          <Badge variant="outline">
                            <IconStarFilled className="text-yellow-500 dark:text-yellow-400" />
                            Default
                          </Badge>
                        )}
                      </div>
                      <p className="truncate text-xs text-muted-foreground">
                        Joined{" "}
                        <time suppressHydrationWarning>
                          {formatDate(org.joinedAt)}
                        </time>
                      </p>
                    </div>
                    {pendingSlug === org.slug ? (
                      <Spinner />
                    ) : (
                      <Badge variant="secondary">{org.role}</Badge>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
