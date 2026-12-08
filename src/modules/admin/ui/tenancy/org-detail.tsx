"use client"

import { IconPencil, IconTrash } from "@tabler/icons-react"
import { formatDate } from "date-fns"
import type { Route } from "next"
import Link from "next/link"
import { useRouter } from "next/navigation"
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
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { initials } from "@/helpers/initials"
import { api } from "@/lib/api/client"
import { organizationPath } from "@/lib/organization-path"
import { AdminPageHeader } from "@/modules/admin/layout/page-header"

import { timeAgo } from "../../helpers/format"
import { ActivityFeed } from "../shared/activity-feed"
import { ConfirmDialog } from "../shared/confirm-dialog"
import { DetailList } from "../shared/detail-list"
import { FormDialog } from "../shared/form-dialog"
import { InstanceStatus } from "../shared/status"

export function AdminOrgDetail({ id }: { id: string }) {
  const router = useRouter()
  const utils = api.useUtils()
  const [org] = api.admin.organization.get.useSuspenseQuery({ id })
  const [renaming, setRenaming] = React.useState(false)
  const [deleting, setDeleting] = React.useState(false)
  const [name, setName] = React.useState(org.name)
  const nameId = React.useId()

  const rename = api.admin.organization.rename.useMutation({
    onError: (error) => toast.error(error.message),
    async onSuccess() {
      toast.success("Organization renamed")
      setRenaming(false)
      await utils.admin.organization.invalidate()
    },
  })
  const remove = api.admin.organization.delete.useMutation({
    onError: (error) => toast.error(error.message),
    async onSuccess() {
      toast.success(`${org.name} deleted`)
      setDeleting(false)
      await Promise.all([
        utils.admin.organization.invalidate(),
        utils.admin.overview.invalidate(),
      ])
      router.push("/admin/orgs")
    },
  })

  return (
    <div className="flex flex-col gap-4">
      <AdminPageHeader
        actions={
          <>
            <Button
              onClick={() => {
                setName(org.name)
                setRenaming(true)
              }}
              variant="outline"
            >
              <IconPencil />
              Rename
            </Button>
            <Button
              disabled={org.instanceCount > 0}
              onClick={() => setDeleting(true)}
              title={
                org.instanceCount > 0 ? "Delete its instances first" : undefined
              }
              variant="destructive"
            >
              <IconTrash />
              Delete
            </Button>
          </>
        }
        description={`${org.slug} · created ${formatDate(org.createdAt, "PP")}`}
        title={org.name}
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>Overview</CardTitle>
          </CardHeader>
          <CardContent>
            <DetailList
              items={[
                {
                  label: "Member view",
                  value: (
                    <Link
                      className="text-primary hover:underline"
                      href={organizationPath(org.slug) as Route}
                    >
                      Open dashboard
                    </Link>
                  ),
                },
                { label: "Members", value: org.memberCount },
                { label: "Live instances", value: org.instanceCount },
                { label: "SSH keys", value: org.sshKeyCount },
                { label: "API keys", value: org.apiKeyCount },
                {
                  label: "Pending invitations",
                  value: org.pendingInvitationCount,
                },
                {
                  label: "ID",
                  value: <span className="font-mono text-xs">{org.id}</span>,
                },
              ]}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Members</CardTitle>
            <CardDescription>
              Roles are managed by the org&apos;s owners
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col divide-y">
            {org.members.map((m) => (
              <Link
                className="hover:bg-muted/50 -mx-2 flex items-center gap-3 px-2 py-2"
                href={`/admin/users/${m.userId}` as Route}
                key={m.id}
              >
                <Avatar className="size-8">
                  <AvatarImage alt={m.name} src={m.image ?? undefined} />
                  <AvatarFallback>{initials(m.name)}</AvatarFallback>
                </Avatar>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm">{m.name}</p>
                  <p className="text-muted-foreground truncate text-xs">
                    {m.email}
                  </p>
                </div>
                <div className="flex gap-1">
                  {m.role.split(",").map((role) => (
                    <Badge
                      key={role}
                      variant={role.trim() === "owner" ? "default" : "outline"}
                    >
                      {role.trim()}
                    </Badge>
                  ))}
                </div>
              </Link>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Instances</CardTitle>
            <CardDescription>{org.instanceCount} live</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col divide-y">
            {org.instances.length === 0 ? (
              <p className="text-muted-foreground text-sm">No instances.</p>
            ) : (
              org.instances.map((i) => (
                <Link
                  className="hover:bg-muted/50 -mx-2 flex items-center justify-between gap-3 px-2 py-2"
                  href={`/admin/instances/${i.id}` as Route}
                  key={i.id}
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm">{i.hostname}</p>
                    <p className="text-muted-foreground text-xs">
                      {timeAgo(i.createdAt)}
                    </p>
                  </div>
                  <InstanceStatus status={i.status} />
                </Link>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      <Card className="pb-0">
        <CardHeader>
          <CardTitle>Activity</CardTitle>
          <CardDescription>
            Everything logged in this organization
          </CardDescription>
        </CardHeader>
        <CardContent className="px-0">
          <ActivityFeed filters={{ organizationId: org.id }} />
        </CardContent>
      </Card>

      <FormDialog
        canSubmit={name.trim() !== "" && name.trim() !== org.name}
        description="Only the display name changes; the slug and URLs stay the same."
        onOpenChange={setRenaming}
        onSubmit={() => rename.mutate({ id: org.id, name: name.trim() })}
        open={renaming}
        pending={rename.isPending}
        submitLabel="Rename"
        title="Rename organization"
      >
        <Field>
          <FieldLabel htmlFor={nameId}>Name</FieldLabel>
          <Input
            id={nameId}
            onChange={(e) => setName(e.target.value)}
            value={name}
          />
        </Field>
      </FormDialog>

      <ConfirmDialog
        confirmLabel="Delete organization"
        confirmText={org.slug}
        description="Members, roles, SSH keys, API keys, invitations and its activity log are deleted. Members who defaulted to it are switched to another of their organizations."
        destructive
        onConfirm={() => remove.mutate({ id: org.id })}
        onOpenChange={setDeleting}
        open={deleting}
        pending={remove.isPending}
        title={`Delete ${org.name}?`}
      />
    </div>
  )
}
