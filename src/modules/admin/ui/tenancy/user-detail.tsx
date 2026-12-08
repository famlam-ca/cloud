"use client"

import {
  IconBan,
  IconLogout,
  IconShieldCheck,
  IconShieldOff,
  IconUserCheck,
} from "@tabler/icons-react"
import { formatDate } from "date-fns"
import type { Route } from "next"
import Link from "next/link"
import * as React from "react"
import { toast } from "sonner"

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { initials } from "@/helpers/initials"
import { api } from "@/lib/api/client"

import { timeAgo } from "../../helpers/format"
import { ActivityFeed } from "../shared/activity-feed"
import { ConfirmDialog } from "../shared/confirm-dialog"
import { DetailList } from "../shared/detail-list"
import { UserBadges } from "./user-list"

type Pending = "admin" | "unadmin" | "ban" | "unban" | "sessions" | null

export function AdminUserDetail({
  currentUserId,
  id,
}: {
  currentUserId: string
  id: string
}) {
  const utils = api.useUtils()
  const [user] = api.admin.user.get.useSuspenseQuery({ id })
  const [confirm, setConfirm] = React.useState<Pending>(null)
  const [banReason, setBanReason] = React.useState("")
  const [banDays, setBanDays] = React.useState("")
  const formId = React.useId()

  const isSelf = currentUserId === user.id

  const done = (message: string) => async () => {
    toast.success(message)
    setConfirm(null)
    await Promise.all([
      utils.admin.user.invalidate(),
      utils.admin.overview.invalidate(),
    ])
  }
  const onError = (error: { message: string }) => toast.error(error.message)

  const setRole = api.admin.user.setRole.useMutation({
    onError,
    onSuccess: done("Role updated"),
  })
  const ban = api.admin.user.ban.useMutation({
    onError,
    onSuccess: done("User banned"),
  })
  const unban = api.admin.user.unban.useMutation({
    onError,
    onSuccess: done("Ban lifted"),
  })
  const revoke = api.admin.user.revokeSessions.useMutation({
    onError,
    onSuccess: done("Signed out everywhere"),
  })

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <header className="flex flex-wrap items-center justify-between gap-4 px-(--card-spacing)">
          <div className="flex min-w-0 items-center gap-4">
            <Avatar className="size-14">
              <AvatarImage alt={user.name} src={user.image ?? undefined} />
              <AvatarFallback>{initials(user.name)}</AvatarFallback>
            </Avatar>
            <div className="min-w-0 space-y-1">
              <h1 className="font-heading truncate text-2xl font-semibold tracking-wider uppercase">
                {user.name}
              </h1>
              <p className="text-muted-foreground truncate text-sm">
                {user.email}
              </p>
              <UserBadges user={user} />
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {user.isAdmin ? (
              <Button
                disabled={isSelf}
                onClick={() => setConfirm("unadmin")}
                variant="outline"
              >
                <IconShieldOff />
                Remove admin
              </Button>
            ) : (
              <Button onClick={() => setConfirm("admin")} variant="outline">
                <IconShieldCheck />
                Make admin
              </Button>
            )}
            <Button onClick={() => setConfirm("sessions")} variant="outline">
              <IconLogout />
              Sign out everywhere
            </Button>
            {user.banned ? (
              <Button onClick={() => setConfirm("unban")} variant="outline">
                <IconUserCheck />
                Unban
              </Button>
            ) : (
              <Button
                disabled={isSelf}
                onClick={() => {
                  setBanReason("")
                  setBanDays("")
                  setConfirm("ban")
                }}
                variant="destructive"
              >
                <IconBan />
                Ban
              </Button>
            )}
          </div>
        </header>
      </Card>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Account</CardTitle>
          </CardHeader>
          <CardContent>
            <DetailList
              items={[
                { label: "Joined", value: formatDate(user.createdAt, "PPp") },
                { label: "Platform role", value: user.role ?? "user" },
                {
                  label: "Ban",
                  value: user.banned
                    ? `${user.banReason ?? "No reason given"}${user.banExpires ? ` · until ${formatDate(user.banExpires, "PP")}` : " · permanent"}`
                    : "—",
                },
                { label: "SSH keys", value: user.sshKeyCount },
                { label: "API keys created", value: user.apiKeyCount },
                {
                  label: "ID",
                  value: <span className="font-mono text-xs">{user.id}</span>,
                },
              ]}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Organizations</CardTitle>
            <CardDescription>
              {user.memberships.length} memberships
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col divide-y">
            {user.memberships.length === 0 ? (
              <p className="text-muted-foreground text-sm">
                Not in any organization.
              </p>
            ) : (
              user.memberships.map((m) => (
                <div
                  className="flex items-center justify-between gap-3 py-2"
                  key={m.organization.id}
                >
                  <Link
                    className="truncate hover:underline"
                    href={`/admin/orgs/${m.organization.id}` as Route}
                  >
                    {m.organization.name}
                  </Link>
                  <div className="flex items-center gap-2">
                    {m.role.split(",").map((role) => (
                      <Badge key={role} variant="outline">
                        {role.trim()}
                      </Badge>
                    ))}
                    <span className="text-muted-foreground text-xs">
                      {timeAgo(m.joinedAt)}
                    </span>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Sessions</CardTitle>
          <CardDescription>Signed-in devices, stored in Redis</CardDescription>
        </CardHeader>
        <CardContent>
          {user.sessionsError ? (
            <p className="text-muted-foreground text-sm">
              {user.sessionsError}
            </p>
          ) : user.sessions.length === 0 ? (
            <p className="text-muted-foreground text-sm">No active sessions.</p>
          ) : (
            <div className="border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="px-3">IP</TableHead>
                    <TableHead className="hidden px-3 md:table-cell">
                      Device
                    </TableHead>
                    <TableHead className="px-3">Started</TableHead>
                    <TableHead className="hidden px-3 sm:table-cell">
                      Expires
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {user.sessions.map((s) => (
                    <TableRow key={s.id}>
                      <TableCell className="px-3 font-mono text-xs">
                        {s.ipAddress ?? "—"}
                      </TableCell>
                      <TableCell className="text-muted-foreground hidden max-w-sm truncate px-3 text-xs md:table-cell">
                        {s.userAgent ?? "—"}
                      </TableCell>
                      <TableCell className="px-3 text-sm">
                        {timeAgo(s.createdAt)}
                      </TableCell>
                      <TableCell className="hidden px-3 text-sm sm:table-cell">
                        {formatDate(s.expiresAt, "PP")}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <Card className="pb-0">
        <CardHeader>
          <CardTitle>Activity</CardTitle>
          <CardDescription>
            What this user did, in every organization
          </CardDescription>
        </CardHeader>
        <CardContent className="px-0">
          <ActivityFeed filters={{ actorId: user.id }} showOrganization />
        </CardContent>
      </Card>

      <ConfirmDialog
        confirmLabel="Make admin"
        description="Platform admins can see and change everything in this panel, in every organization."
        onConfirm={() => setRole.mutate({ id: user.id, role: "admin" })}
        onOpenChange={(open) => !open && setConfirm(null)}
        open={confirm === "admin"}
        pending={setRole.isPending}
        title={`Make ${user.name} a platform admin?`}
      />
      <ConfirmDialog
        confirmLabel="Remove admin"
        description="They keep their organizations and roles there, but lose the admin panel."
        destructive
        onConfirm={() => setRole.mutate({ id: user.id, role: "user" })}
        onOpenChange={(open) => !open && setConfirm(null)}
        open={confirm === "unadmin"}
        pending={setRole.isPending}
        title={`Remove ${user.name}'s admin role?`}
      />
      <ConfirmDialog
        confirmLabel="Sign out"
        description="Every session is revoked. They can sign in again unless they're banned."
        onConfirm={() => revoke.mutate({ id: user.id })}
        onOpenChange={(open) => !open && setConfirm(null)}
        open={confirm === "sessions"}
        pending={revoke.isPending}
        title={`Sign ${user.name} out everywhere?`}
      />
      <ConfirmDialog
        confirmLabel="Lift ban"
        description="They can sign in again and their API keys work again."
        onConfirm={() => unban.mutate({ id: user.id })}
        onOpenChange={(open) => !open && setConfirm(null)}
        open={confirm === "unban"}
        pending={unban.isPending}
        title={`Unban ${user.name}?`}
      />
      <ConfirmDialog
        confirmLabel="Ban user"
        description="They're signed out now, can't sign in, and their API keys stop working. Their instances keep running."
        destructive
        onConfirm={() =>
          ban.mutate({
            expiresInDays: banDays ? Number.parseInt(banDays, 10) : null,
            id: user.id,
            reason: banReason.trim() || null,
          })
        }
        onOpenChange={(open) => !open && setConfirm(null)}
        open={confirm === "ban"}
        pending={ban.isPending}
        title={`Ban ${user.name}?`}
      >
        <div className="space-y-4">
          <Field>
            <FieldLabel htmlFor={`${formId}-reason`}>Reason</FieldLabel>
            <Input
              id={`${formId}-reason`}
              onChange={(e) => setBanReason(e.target.value)}
              placeholder="Shown to them on sign-in"
              value={banReason}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor={`${formId}-days`}>Duration (days)</FieldLabel>
            <Input
              id={`${formId}-days`}
              max={365}
              min={1}
              onChange={(e) => setBanDays(e.target.value)}
              placeholder="Leave empty for a permanent ban"
              type="number"
              value={banDays}
            />
            <FieldDescription>1–365 days.</FieldDescription>
          </Field>
        </div>
      </ConfirmDialog>
    </div>
  )
}
