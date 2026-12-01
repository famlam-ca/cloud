"use client"

import { IconPlus, IconTrash } from "@tabler/icons-react"
import * as React from "react"
import { toast } from "sonner"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { ScrollArea } from "@/components/ui/scroll-area"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import { api } from "@/lib/api/client"
import type { PermissionKey } from "@/server/permissions/registry"

import {
  ALL_PERMISSIONS,
  appliesToInstance,
  groupByResource,
  memberRoleLabel,
  permissionLabel,
  roleLabel,
} from "../helpers/permission-meta"

interface Member {
  email: string
  id: string
  manageable: boolean
  name: string
  role: string
}

const ORG_SCOPE = "org"

function Section({
  children,
  description,
  title,
}: {
  children: React.ReactNode
  description: string
  title: string
}) {
  return (
    <section className="space-y-3">
      <div>
        <h3 className="font-medium">{title}</h3>
        <p className="text-muted-foreground text-xs">{description}</p>
      </div>
      <div className="space-y-2">{children}</div>
    </section>
  )
}

function Row({ children }: { children: React.ReactNode }) {
  return (
    <div className="bg-muted/30 flex items-center gap-3 border px-3 py-2">
      {children}
    </div>
  )
}

function RemoveButton({
  disabled,
  label,
  onClick,
}: {
  disabled: boolean
  label: string
  onClick: () => void
}) {
  return (
    <Button
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      size="icon-sm"
      title={label}
      variant="ghost"
    >
      <IconTrash />
      <span className="sr-only">{label}</span>
    </Button>
  )
}

interface InstanceOption {
  hostname: string
  id: string
}

function scopeItems(instance: InstanceOption[]) {
  return [
    { label: "Whole organization", value: ORG_SCOPE },
    ...instance.map((i) => ({
      label: i.hostname,
      value: i.id,
    })),
  ]
}

function ScopeSelect({
  instances,
  onChange,
  value,
}: {
  instances: InstanceOption[]
  onChange: (value: string) => void
  value: string
}) {
  const items = scopeItems(instances)

  return (
    <Select
      items={items}
      onValueChange={(next) => onChange(next ?? ORG_SCOPE)}
      value={value}
    >
      <SelectTrigger aria-label="Scope" className="w-44">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {items.map((item) => (
          <SelectItem key={item.value} value={item.value}>
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

function AddRoleForm({
  instances,
  memberId,
  onDone,
}: {
  instances: InstanceOption[]
  memberId: string
  onDone: () => void
}) {
  const [roles] = api.access.roles.useSuspenseQuery()
  const assignable = roles.filter((r) => r.assignable)

  const [role, setRole] = React.useState<string | null>(null)
  const [scope, setScope] = React.useState<string>(ORG_SCOPE)

  const addBinding = api.access.addBinding.useMutation({
    onError: (error) => toast.error(error.message),
    onSuccess() {
      toast.success("Role assigned")
      setRole(null)
      onDone()
    },
  })

  return (
    <form
      className="flex flex-wrap items-center gap-2 pt-1"
      onSubmit={(e) => {
        e.preventDefault()
        if (!role) return
        addBinding.mutate({
          instanceId: scope === ORG_SCOPE ? null : scope,
          memberId,
          role: role as Parameters<typeof addBinding.mutate>[0]["role"],
        })
      }}
    >
      <Select
        items={assignable.map((r) => ({ label: r.label, value: r.name }))}
        onValueChange={setRole}
        value={role}
      >
        <SelectTrigger aria-label="Role" className="w-40">
          <SelectValue placeholder="Add a role" />
        </SelectTrigger>
        <SelectContent>
          {assignable.map((r) => (
            <SelectItem key={r.name} value={r.name}>
              {r.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <ScopeSelect instances={instances} onChange={setScope} value={scope} />

      <Button disabled={!role || addBinding.isPending} size="sm" type="submit">
        {addBinding.isPending ? <Spinner /> : <IconPlus />}
        Assign
      </Button>
    </form>
  )
}

function AddOverrideForm({
  instances,
  memberId,
  onDone,
}: {
  instances: InstanceOption[]
  memberId: string
  onDone: () => void
}) {
  const [permission, setPermission] = React.useState<string | null>(null)
  const [effect, setEffect] = React.useState<"allow" | "deny">("deny")
  const [scope, setScope] = React.useState<string>(ORG_SCOPE)
  const [reason, setReason] = React.useState("")

  // Some permissions, like creating instances, only make sense org-wide.
  const options: PermissionKey[] = ALL_PERMISSIONS.filter(
    (key: PermissionKey) => scope === ORG_SCOPE || appliesToInstance(key),
  )

  const setOverride = api.access.setOverride.useMutation({
    onError: (error) => toast.error(error.message),
    onSuccess() {
      toast.success("Override saved")
      setPermission(null)
      setReason("")
      onDone()
    },
  })

  function changeScope(next: string) {
    setScope(next)
    if (
      permission &&
      next !== ORG_SCOPE &&
      !options.some((key) => key === permission && appliesToInstance(key))
    ) {
      setPermission(null)
    }
  }

  return (
    <form
      className="space-y-2 pt-1"
      onSubmit={(e) => {
        e.preventDefault()
        const selected = options.find((key) => key === permission)
        if (!selected) return
        setOverride.mutate({
          effect,
          instanceId: scope === ORG_SCOPE ? null : scope,
          memberId,
          permission: selected,
          reason: reason.trim() || null,
        })
      }}
    >
      <div className="flex flex-wrap items-center gap-2">
        <Select
          items={[
            { label: "Deny", value: "deny" },
            { label: "Allow", value: "allow" },
          ]}
          onValueChange={(value) =>
            setEffect(value === "allow" ? "allow" : "deny")
          }
          value={effect}
        >
          <SelectTrigger aria-label="Effect" className="w-24">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="deny">Deny</SelectItem>
            <SelectItem value="allow">Allow</SelectItem>
          </SelectContent>
        </Select>

        <Select
          items={options.map((key) => ({
            label: permissionLabel(key),
            value: key,
          }))}
          onValueChange={setPermission}
          value={permission}
        >
          <SelectTrigger aria-label="Permission" className="w-56">
            <SelectValue placeholder="Choose a permission" />
          </SelectTrigger>
          <SelectContent>
            {options.map((key) => (
              <SelectItem key={key} value={key}>
                {permissionLabel(key)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <ScopeSelect
          instances={instances}
          onChange={changeScope}
          value={scope}
        />
      </div>

      <div className="flex items-center gap-2">
        <Input
          aria-label="Reason (optional)"
          maxLength={200}
          onChange={(event) => setReason(event.target.value)}
          placeholder="Reason (optional)"
          value={reason}
        />
        <Button
          disabled={!permission || setOverride.isPending}
          size="sm"
          type="submit"
        >
          {setOverride.isPending ? <Spinner /> : <IconPlus />}
          Save
        </Button>
      </div>
    </form>
  )
}

function MemberAccess({ member }: { member: Member }) {
  const utils = api.useUtils()

  const { data, isPending } = api.access.memberAccess.useQuery({
    memberId: member.id,
  })

  function refresh() {
    void utils.access.memberAccess.invalidate({ memberId: member.id })
    void utils.access.members.invalidate()
  }

  const removeBinding = api.access.removeBinding.useMutation({
    onError: (error) => toast.error(error.message),
    onSuccess() {
      toast.success("Role removed")
      refresh()
    },
  })

  const removeOverride = api.access.removeOverride.useMutation({
    onError: (error) => toast.error(error.message),
    onSuccess() {
      toast.success("Override removed")
      refresh()
    },
  })

  return (
    <>
      <SheetHeader>
        <SheetTitle>{member.name}</SheetTitle>
        <SheetDescription>
          {member.email}
          {member.manageable
            ? ""
            : " - You can view this member's access but not change it."}
        </SheetDescription>
      </SheetHeader>
      <ScrollArea className="flex-1 min-h-0">
        <div className="space-y-8 px-4 pb-6">
          {isPending || !data ? (
            <div className="space-y-3">
              <Skeleton className="h-6 w-1/3" />
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-6 w-1/3" />
              <Skeleton className="h-16 w-full" />
            </div>
          ) : (
            <>
              <Section
                description="A role grants a set of permissions, everywhere in the organization or on a single instance."
                title="Roles"
              >
                <Row>
                  <div className="flex-1">
                    <span className="font-medium">
                      {memberRoleLabel(member.role)}
                    </span>
                    <p className="text-muted-foreground text-xs">
                      Organization role - applies everywhere
                    </p>
                  </div>
                </Row>

                {data.bindings.map((binding) => (
                  <Row key={binding.id}>
                    {/* removed min-h-0 */}
                    <div className="flex-1">
                      <span className="font-medium">
                        {roleLabel(binding.role)}
                      </span>
                      <p className="text-muted-foreground truncate text-xs">
                        {binding.instanceId
                          ? `On ${binding.instanceHostname ?? "a removed instance"}`
                          : "Whole organization"}
                      </p>
                    </div>
                    {member.manageable ? (
                      <RemoveButton
                        disabled={removeBinding.isPending}
                        label={`Remove ${roleLabel(binding.role)}`}
                        onClick={() => removeBinding.mutate({ id: binding.id })}
                      />
                    ) : null}
                  </Row>
                ))}

                {member.manageable ? (
                  <AddRoleForm
                    instances={data.instances}
                    memberId={member.id}
                    onDone={refresh}
                  />
                ) : null}
              </Section>

              <Section
                description="Allow or deny one permission for this member. Deny always wins, even over a role."
                title="Overrides"
              >
                {data.overrides.length === 0 ? (
                  <p className="text-muted-foreground text-sm">No overrides</p>
                ) : null}

                {data.overrides.map((override) => (
                  <Row key={override.id}>
                    {/* removed min-h-0 */}
                    <div className="flex-1">
                      <div className="flex items-center gap-2">
                        <Badge
                          variant={
                            override.effect === "deny"
                              ? "destructive"
                              : "success"
                          }
                        >
                          {override.effect === "deny" ? "Deny" : "Allow"}
                        </Badge>
                        <span className="truncate font-medium">
                          {permissionLabel(override.permission)}
                        </span>
                      </div>
                      <p className="text-muted-foreground truncate text-xs">
                        {override.instanceId
                          ? `On ${override.instanceHostname ?? "a removed instance"}`
                          : "Whole organization"}
                        {override.reason ? ` · ${override.reason}` : ""}
                      </p>
                    </div>
                    {member.manageable ? (
                      <RemoveButton
                        disabled={removeOverride.isPending}
                        label="Remove override"
                        onClick={() =>
                          removeOverride.mutate({ id: override.id })
                        }
                      />
                    ) : null}
                  </Row>
                ))}

                {member.manageable ? (
                  <AddOverrideForm
                    instances={data.instances}
                    memberId={member.id}
                    onDone={refresh}
                  />
                ) : null}
              </Section>

              <Section
                description="What this member can do across the whole organization right now. Roles and overrides limited to one instance aren't included."
                title="Effective access"
              >
                {data.effective.length === 0 ? (
                  <p className="text-muted-foreground text-sm">
                    Nothing organization-wide.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {groupByResource(data.effective).map((group) => (
                      <div key={group.resource}>
                        <p className="text-muted-foreground mb-1 text-xs font-medium">
                          {group.label}
                        </p>
                        <div className="flex flex-wrap gap-1">
                          {group.items.map((key) => (
                            <Badge key={key} variant="outline">
                              {permissionLabel(key)}
                            </Badge>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </Section>
            </>
          )}
        </div>
      </ScrollArea>
    </>
  )
}

export function MemberAccessSheet({
  member,
  onOpenChange,
}: {
  member: Member | null
  onOpenChange: (open: boolean) => void
}) {
  return (
    <Sheet onOpenChange={onOpenChange} open={member !== null}>
      <SheetContent className="w-full data-[size=right]:sm:max-w-xl">
        {member ? <MemberAccess member={member} /> : null}
      </SheetContent>
    </Sheet>
  )
}
