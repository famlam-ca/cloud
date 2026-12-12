"use client"

import {
  IconAlertTriangle,
  IconLink,
  IconPlus,
  IconShield,
  IconUnlink,
} from "@tabler/icons-react"
import Link from "next/link"
import * as React from "react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle,
} from "@/components/ui/item"
import {
  ResponsiveDialog,
  ResponsiveDialogAction,
  ResponsiveDialogBody,
  ResponsiveDialogCancel,
  ResponsiveDialogContent,
  ResponsiveDialogDescription,
  ResponsiveDialogFooter,
  ResponsiveDialogForm,
  ResponsiveDialogHeader,
  ResponsiveDialogMedia,
  ResponsiveDialogTitle,
  ResponsiveDialogTrigger,
} from "@/components/ui/responsive-dialog"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import { api } from "@/lib/api/client"
import { organizationPath } from "@/lib/organization-path"

type AttachedGroup = {
  description: null | string
  name: string
  ruleCount: number
  securityGroupId: string
}

function plural(count: number, one: string, many: string) {
  return `${count} ${count === 1 ? one : many}`
}

export function AttachedSecurityGroups({
  instanceId,
  slug,
}: {
  instanceId: string
  slug: string
}) {
  const [groups] = api.securityGroupAttachment.listForInstance.useSuspenseQuery(
    { instanceId },
  )
  const [instanceAccess] = api.access.forInstance.useSuspenseQuery({
    instanceId,
  })
  const [orgAccess] = api.access.forOrg.useSuspenseQuery()

  const canReadGroups = orgAccess.permissions.includes("securityGroup:read")
  const canChange =
    canReadGroups && instanceAccess.permissions.includes("firewall:write")

  return (
    <Card size="sm">
      <CardHeader>
        <CardTitle>Security groups</CardTitle>
        <CardDescription>
          Checked after this instance&apos;s own rules.
        </CardDescription>
        {canChange && (
          <CardAction>
            <AttachSecurityGroupDialog
              attachedIds={groups.map((g) => g.securityGroupId)}
              instanceId={instanceId}
              slug={slug}
            />
          </CardAction>
        )}
      </CardHeader>
      <CardContent>
        {groups.length === 0 ? (
          <Empty className="bg-muted/40 border border-dashed py-6">
            <EmptyHeader>
              <EmptyTitle>No security groups attached</EmptyTitle>
              <EmptyDescription>
                {canChange
                  ? "Attach one to apply the organization's shared rules here."
                  : "Only this instance's own rules apply."}
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <ol className="flex flex-col gap-2">
            {groups.map((group, index) => (
              <li key={group.securityGroupId}>
                <AttachedGroupRow
                  canChange={canChange}
                  canReadGroups={canReadGroups}
                  group={group}
                  instanceId={instanceId}
                  position={index + 1}
                  slug={slug}
                />
              </li>
            ))}
          </ol>
        )}
      </CardContent>
    </Card>
  )
}

function AttachedGroupRow({
  canChange,
  canReadGroups,
  group,
  instanceId,
  position,
  slug,
}: {
  canChange: boolean
  canReadGroups: boolean
  group: AttachedGroup
  instanceId: string
  position: number
  slug: string
}) {
  return (
    <Item size="sm" variant="outline">
      <ItemMedia className="text-muted-foreground w-5 justify-center text-sm tabular-nums">
        {position}
      </ItemMedia>
      <ItemContent>
        <ItemTitle className="max-w-full truncate">
          {canReadGroups ? (
            <Link
              className="truncate hover:underline"
              href={organizationPath(
                slug,
                `security-groups/${group.securityGroupId}`,
              )}
            >
              {group.name}
            </Link>
          ) : (
            group.name
          )}
        </ItemTitle>
        <ItemDescription className="line-clamp-1">
          {plural(group.ruleCount, "rule", "rules")}
          {group.description ? ` · ${group.description}` : ""}
        </ItemDescription>
      </ItemContent>
      {canChange && (
        <ItemActions>
          <DetachSecurityGroupDialog group={group} instanceId={instanceId} />
        </ItemActions>
      )}
    </Item>
  )
}

function useInvalidateInstanceGroups(instanceId: string) {
  const utils = api.useUtils()
  return () => {
    void utils.securityGroupAttachment.listForInstance.invalidate({
      instanceId,
    })
    void utils.instance.firewallStatus.invalidate({ instanceId })
    void utils.securityGroup.list.invalidate()
  }
}

function AttachSecurityGroupDialog({
  attachedIds,
  instanceId,
  slug,
}: {
  attachedIds: string[]
  instanceId: string
  slug: string
}) {
  const formId = React.useId()
  const [open, setOpen] = React.useState(false)
  const [selected, setSelected] = React.useState<null | string>(null)
  const invalidate = useInvalidateInstanceGroups(instanceId)

  const groups = api.securityGroup.list.useQuery(undefined, { enabled: open })
  const attached = new Set(attachedIds)
  const available = (groups.data ?? []).filter((g) => !attached.has(g.id))
  const selectedGroup = available.find((g) => g.id === selected)

  const attach = api.securityGroupAttachment.attach.useMutation({
    onSuccess() {
      invalidate()
      setOpen(false)
    },
  })

  return (
    <ResponsiveDialog
      onOpenChange={(next) => {
        setOpen(next)
        if (next) {
          setSelected(null)
          attach.reset()
        }
      }}
      open={open}
    >
      <ResponsiveDialogTrigger render={<Button size="sm" variant="outline" />}>
        <IconPlus /> Attach
      </ResponsiveDialogTrigger>
      <ResponsiveDialogContent>
        <ResponsiveDialogForm
          onSubmit={(e) => {
            e.preventDefault()
            if (selected) {
              attach.mutate({ instanceId, securityGroupId: selected })
            }
          }}
        >
          <ResponsiveDialogHeader>
            <ResponsiveDialogTitle>
              Attach a security group
            </ResponsiveDialogTitle>
            <ResponsiveDialogDescription>
              Its rules apply to this instance after its own rules and after any
              groups already attached.
            </ResponsiveDialogDescription>
          </ResponsiveDialogHeader>
          <ResponsiveDialogBody className="space-y-4">
            {groups.isPending ? (
              <Skeleton className="h-9 w-full" />
            ) : groups.error ? (
              <Alert variant="destructive">
                <IconAlertTriangle />
                <AlertDescription className="flex flex-wrap items-center gap-2">
                  Couldn&apos;t load the security groups.
                  <Button
                    onClick={() => void groups.refetch()}
                    size="xs"
                    type="button"
                    variant="outline"
                  >
                    Retry
                  </Button>
                </AlertDescription>
              </Alert>
            ) : available.length === 0 ? (
              <Empty className="bg-muted/40 border border-dashed py-6">
                <EmptyHeader>
                  <EmptyTitle>Nothing to attach</EmptyTitle>
                  <EmptyDescription>
                    {groups.data.length === 0
                      ? "This organization has no security groups yet."
                      : "Every security group is already attached."}{" "}
                    <Link
                      className="underline underline-offset-4"
                      href={organizationPath(slug, "security-groups")}
                    >
                      Manage security groups
                    </Link>
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            ) : (
              <Field>
                <FieldLabel htmlFor={`${formId}-group`}>
                  Security group
                </FieldLabel>
                <Select
                  onValueChange={(value) => setSelected(value)}
                  value={selected}
                >
                  <SelectTrigger className="w-full" id={`${formId}-group`}>
                    <SelectValue placeholder="Choose a group">
                      {selectedGroup?.name}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {available.map((group) => (
                      <SelectItem key={group.id} value={group.id}>
                        {group.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {selectedGroup && (
                  <FieldDescription>
                    {plural(selectedGroup.ruleCount, "rule", "rules")}
                    {selectedGroup.description
                      ? ` · ${selectedGroup.description}`
                      : ""}
                  </FieldDescription>
                )}
              </Field>
            )}
            {attach.error && (
              <Alert variant="destructive">
                <IconAlertTriangle />
                <AlertDescription>{attach.error.message}</AlertDescription>
              </Alert>
            )}
          </ResponsiveDialogBody>
          <ResponsiveDialogFooter>
            <ResponsiveDialogCancel disabled={attach.isPending} type="button">
              Cancel
            </ResponsiveDialogCancel>
            <Button disabled={!selected || attach.isPending} type="submit">
              {attach.isPending ? <Spinner /> : <IconLink />}
              {attach.isPending ? "Attaching…" : "Attach"}
            </Button>
          </ResponsiveDialogFooter>
        </ResponsiveDialogForm>
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  )
}

function DetachSecurityGroupDialog({
  group,
  instanceId,
}: {
  group: AttachedGroup
  instanceId: string
}) {
  const [open, setOpen] = React.useState(false)
  const invalidate = useInvalidateInstanceGroups(instanceId)

  const detach = api.securityGroupAttachment.detach.useMutation({
    onSuccess() {
      invalidate()
      setOpen(false)
    },
  })

  return (
    <ResponsiveDialog
      onOpenChange={(next) => {
        setOpen(next)
        if (next) detach.reset()
      }}
      open={open}
      variant="alert"
    >
      <ResponsiveDialogTrigger
        render={
          <Button
            aria-label={`Detach ${group.name}`}
            size="sm"
            variant="ghost"
          />
        }
      >
        <IconUnlink />
        <span className="max-sm:sr-only">Detach</span>
      </ResponsiveDialogTrigger>
      <ResponsiveDialogContent>
        <ResponsiveDialogHeader>
          <ResponsiveDialogMedia variant="destructive">
            <IconShield />
          </ResponsiveDialogMedia>
          <ResponsiveDialogTitle>
            Detach &quot;{group.name}&quot;?
          </ResponsiveDialogTitle>
          <ResponsiveDialogDescription>
            Its rules stop applying to this instance. Traffic only they allowed
            will be blocked. The group itself is kept.
          </ResponsiveDialogDescription>
        </ResponsiveDialogHeader>
        {detach.error && (
          <ResponsiveDialogBody>
            <Alert variant="destructive">
              <IconAlertTriangle />
              <AlertDescription>{detach.error.message}</AlertDescription>
            </Alert>
          </ResponsiveDialogBody>
        )}
        <ResponsiveDialogFooter>
          <ResponsiveDialogCancel disabled={detach.isPending}>
            Cancel
          </ResponsiveDialogCancel>
          <ResponsiveDialogAction
            disabled={detach.isPending}
            onClick={() =>
              detach.mutate({
                instanceId,
                securityGroupId: group.securityGroupId,
              })
            }
            variant="destructive"
          >
            {detach.isPending && <Spinner />}
            {detach.isPending ? "Detaching…" : "Detach"}
          </ResponsiveDialogAction>
        </ResponsiveDialogFooter>
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  )
}
