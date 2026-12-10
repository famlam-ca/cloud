"use client"

import { Combobox as BaseCombobox } from "@base-ui/react/combobox"
import {
  IconCheck,
  IconPlus,
  IconTrash,
  IconUserMinus,
} from "@tabler/icons-react"
import * as React from "react"
import { toast } from "sonner"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox"
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
  FieldTitle,
} from "@/components/ui/field"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupText,
  InputGroupTextarea,
} from "@/components/ui/input-group"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import {
  ResponsiveDialog,
  ResponsiveDialogAction,
  ResponsiveDialogCancel,
  ResponsiveDialogContent,
  ResponsiveDialogDescription,
  ResponsiveDialogFooter,
  ResponsiveDialogHeader,
  ResponsiveDialogTitle,
} from "@/components/ui/responsive-dialog"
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
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import { plural } from "@/helpers/plural"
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
  roleChangeable: boolean
}

const ORG_SCOPE = "org"

function Section({
  children,
  description,
  summary,
  title,
}: {
  children: React.ReactNode
  description: string
  summary?: string
  title: string
}) {
  return (
    <section className="space-y-4">
      <div className="flex items-start justify-between gap-4 border-b pb-3">
        <div className="min-w-0 space-y-1">
          <h3 className="text-base font-semibold">{title}</h3>
          <p className="text-muted-foreground text-sm leading-relaxed">
            {description}
          </p>
        </div>
        {summary ? (
          <Badge className="shrink-0" variant="outline">
            {summary}
          </Badge>
        ) : null}
      </div>
      <div className="space-y-3">{children}</div>
    </section>
  )
}

function Row({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-lg bg-muted/20 flex items-start gap-3 border px-4 py-3 sm:items-center">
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
  labelledBy,
  onChange,
  value,
}: {
  instances: InstanceOption[]
  labelledBy: string
  onChange: (value: string) => void
  value: string
}) {
  const items = React.useMemo(() => scopeItems(instances), [instances])
  const collection = React.useMemo(
    () =>
      BaseCombobox.createItems(items, {
        getLabel: (item) => item.label,
        getValue: (item) => item.value,
      }),
    [items],
  )

  return (
    <Combobox
      items={collection}
      onValueChange={(next) => onChange(next ?? ORG_SCOPE)}
      value={value}
    >
      <ComboboxInput
        aria-labelledby={labelledBy}
        className="w-full"
        placeholder="Search organization or instances"
      />
      <ComboboxContent>
        <ComboboxList>
          {(item) => (
            <ComboboxItem key={item.value} value={item.value}>
              {item.label}
            </ComboboxItem>
          )}
        </ComboboxList>
        <ComboboxEmpty>No matching scopes.</ComboboxEmpty>
      </ComboboxContent>
    </Combobox>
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
  const formId = React.useId()
  const roleLabelId = `${formId}-role`
  const scopeLabelId = `${formId}-scope`

  const [roles] = api.access.roles.useSuspenseQuery()
  const assignable = React.useMemo(
    () => roles.filter((r) => r.assignable),
    [roles],
  )
  const roleItems = React.useMemo(
    () => assignable.map((r) => ({ label: r.label, value: r.name })),
    [assignable],
  )
  const roleCollection = React.useMemo(
    () =>
      BaseCombobox.createItems(roleItems, {
        getLabel: (item) => item.label,
        getValue: (item) => item.value,
      }),
    [roleItems],
  )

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

  if (assignable.length === 0) {
    return (
      <p className="text-muted-foreground px-1 text-sm">
        No additional roles are available to assign.
      </p>
    )
  }

  return (
    <form
      aria-label="Assign an additional role"
      className="rounded-lg @container/role-form space-y-4 border border-dashed bg-muted/20 p-4"
      onSubmit={(e) => {
        e.preventDefault()
        if (!role) return
        addBinding.mutate({
          instanceId: scope === ORG_SCOPE ? null : scope,
          memberId,
          role,
        })
      }}
    >
      <FieldGroup className="grid grid-cols-1 gap-4 @lg/role-form:grid-cols-2">
        <div className="min-w-0 space-y-2">
          <FieldTitle id={roleLabelId}>Role</FieldTitle>
          <Combobox items={roleCollection} onValueChange={setRole} value={role}>
            <ComboboxInput
              aria-labelledby={roleLabelId}
              className="w-full"
              placeholder="Search roles"
            />
            <ComboboxContent>
              <ComboboxList>
                {(item) => (
                  <ComboboxItem key={item.value} value={item.value}>
                    {item.label}
                  </ComboboxItem>
                )}
              </ComboboxList>
              <ComboboxEmpty>No matching roles.</ComboboxEmpty>
            </ComboboxContent>
          </Combobox>
        </div>

        <div className="min-w-0 space-y-2">
          <FieldTitle id={scopeLabelId}>Scope</FieldTitle>
          <ScopeSelect
            instances={instances}
            labelledBy={scopeLabelId}
            onChange={setScope}
            value={scope}
          />
        </div>
      </FieldGroup>

      <div className="flex justify-end">
        <Button
          disabled={!role || addBinding.isPending}
          size="sm"
          type="submit"
        >
          {addBinding.isPending ? <Spinner /> : <IconPlus />}
          Assign role
        </Button>
      </div>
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
  const [permission, setPermission] = React.useState<PermissionKey | null>(null)
  const [effect, setEffect] = React.useState<"allow" | "deny">("deny")
  const [scope, setScope] = React.useState<string>(ORG_SCOPE)
  const [reason, setReason] = React.useState("")
  const formId = React.useId()
  const effectLabelId = `${formId}-effect`
  const permissionLabelId = `${formId}-permission`
  const scopeLabelId = `${formId}-scope`
  const reasonId = `${formId}-reason`
  const reasonHintId = `${formId}-reason-hint`

  // Some permissions, like creating instances, only make sense org-wide.
  const options = React.useMemo(
    () =>
      ALL_PERMISSIONS.filter(
        (key: PermissionKey) => scope === ORG_SCOPE || appliesToInstance(key),
      ),
    [scope],
  )
  const permissionItems = React.useMemo(
    () =>
      options.map((key) => ({
        label: permissionLabel(key),
        value: key,
      })),
    [options],
  )
  const permissionCollection = React.useMemo(
    () =>
      BaseCombobox.createItems(permissionItems, {
        getLabel: (item) => item.label,
        getValue: (item) => item.value,
      }),
    [permissionItems],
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
      aria-label="Set a permission override"
      className="rounded-lg @container/override-form space-y-4 border border-dashed bg-muted/20 p-4"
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
      <FieldGroup className="grid grid-cols-1 gap-4 @lg/override-form:grid-cols-2">
        <FieldSet className="col-span-full gap-2">
          <FieldLegend id={effectLabelId} variant="label">
            Effect
          </FieldLegend>
          <RadioGroup
            aria-labelledby={effectLabelId}
            className="grid grid-cols-2 gap-2 data"
            onValueChange={(value) => {
              if (value === "allow" || value === "deny") setEffect(value)
            }}
            value={effect}
          >
            {(["deny", "allow"] as const).map((value) => (
              <FieldLabel
                className="has-data-checked:has-[>[data-slot=field]]:not-has-[:disabled,[data-disabled]]:hover:bg-primary/10 dark:has-data-checked:has-[>[data-slot=field]]:not-has-[:disabled,[data-disabled]]:hover:bg-primary/15"
                htmlFor={`${formId}-${value}`}
                key={value}
              >
                <Field className="items-center gap-2" orientation="horizontal">
                  <RadioGroupItem id={`${formId}-${value}`} value={value} />
                  <FieldTitle>{value === "deny" ? "Deny" : "Allow"}</FieldTitle>
                </Field>
              </FieldLabel>
            ))}
          </RadioGroup>
        </FieldSet>

        <div className="min-w-0 space-y-2">
          <FieldTitle id={permissionLabelId}>Permission</FieldTitle>
          <Combobox
            items={permissionCollection}
            onValueChange={setPermission}
            value={permission}
          >
            <ComboboxInput
              aria-labelledby={permissionLabelId}
              className="w-full"
              placeholder="Search permissions"
            />
            <ComboboxContent>
              <ComboboxList className="scroll-fade-y">
                {(item) => (
                  <ComboboxItem key={item.value} value={item.value}>
                    {item.label}
                  </ComboboxItem>
                )}
              </ComboboxList>
              <ComboboxEmpty>No matching permissions.</ComboboxEmpty>
            </ComboboxContent>
          </Combobox>
        </div>

        <div className="min-w-0 space-y-2">
          <FieldTitle id={scopeLabelId}>Scope</FieldTitle>
          <ScopeSelect
            instances={instances}
            labelledBy={scopeLabelId}
            onChange={changeScope}
            value={scope}
          />
        </div>
      </FieldGroup>

      <Field className="gap-2">
        <FieldLabel htmlFor={reasonId}>
          Reason <span className="font-normal">(optional)</span>
        </FieldLabel>
        <InputGroup>
          <InputGroupTextarea
            aria-describedby={reasonHintId}
            className="min-h-24 resize-none"
            id={reasonId}
            maxLength={200}
            onChange={(event) => setReason(event.target.value)}
            placeholder="Reason for this override"
            rows={3}
            value={reason}
          />
          <InputGroupAddon align="block-end">
            <InputGroupText className="text-xs text-muted-foreground">
              {200 - reason.length} characters remaining
            </InputGroupText>
          </InputGroupAddon>
        </InputGroup>
        <FieldDescription className="text-xs" id={reasonHintId}>
          Add context for this exception.
        </FieldDescription>
      </Field>

      <div className="flex justify-end">
        <Button
          disabled={!permission || setOverride.isPending}
          size="sm"
          type="submit"
        >
          {setOverride.isPending ? <Spinner /> : <IconPlus />}
          Save override
        </Button>
      </div>
    </form>
  )
}

const BASE_ROLE_OPTIONS = [
  { label: "Admin", value: "admin" },
  { label: "User", value: "member" },
  { label: "Owner", value: "owner" },
] as const

type BaseRole = (typeof BASE_ROLE_OPTIONS)[number]["value"]

function currentBaseRole(role: string): BaseRole {
  const parts = role.split(",").map((part) => part.trim())
  if (parts.includes("owner")) return "owner"
  if (parts.includes("admin")) return "admin"
  return "member"
}

const BASE_ROLE_HINTS: Record<BaseRole, string> = {
  admin: "Can manage members and instances",
  member: "Gets the User role. Anything more comes from extra roles.",
  owner: "Full access to the organization",
}

function BaseRoleControl({
  member,
  onDone,
}: {
  member: Member
  onDone: () => void
}) {
  const current = currentBaseRole(member.role)

  const [next, setNext] = React.useState<BaseRole | null>(null)

  const setMemberRole = api.access.setMemberRole.useMutation({
    onError: (error) => toast.error(error.message),
    onSettled: () => setNext(null),
    onSuccess() {
      toast.success("Role updated")
      onDone()
    },
  })

  const label = (value: BaseRole) =>
    BASE_ROLE_OPTIONS.find((opt) => opt.value === value)?.label ?? value

  return (
    <>
      <Select
        disabled={setMemberRole.isPending}
        onValueChange={(val) => {
          if (val && val !== current) setNext(val as BaseRole)
        }}
        value={current}
      >
        <SelectTrigger aria-label={`Role for ${member.name}`} className="w-32">
          <SelectValue>{label(current)}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          {BASE_ROLE_OPTIONS.map((opt) => (
            <SelectItem key={opt.value} value={opt.value}>
              {opt.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <ResponsiveDialog
        onOpenChange={(open) => {
          if (!open && !setMemberRole.isPending) setNext(null)
        }}
        open={next !== null}
        variant="alert"
      >
        <ResponsiveDialogContent>
          <ResponsiveDialogHeader>
            <ResponsiveDialogTitle>
              Make {member.name} {next ? label(next) : ""}?
            </ResponsiveDialogTitle>
            <ResponsiveDialogDescription>
              {next ? BASE_ROLE_HINTS[next] : ""}
              {current === "owner" && next === "owner"
                ? "Owners have unrestricted access to this organization."
                : ""}
            </ResponsiveDialogDescription>
          </ResponsiveDialogHeader>
          <ResponsiveDialogFooter>
            <ResponsiveDialogCancel disabled={setMemberRole.isPending}>
              Cancel
            </ResponsiveDialogCancel>
            <ResponsiveDialogAction
              disabled={setMemberRole.isPending}
              onClick={() => {
                if (next) {
                  setMemberRole.mutate({
                    memberId: member.id,
                    role: next,
                  })
                }
              }}
            >
              {setMemberRole.isPending && <Spinner />}
              Change role
            </ResponsiveDialogAction>
          </ResponsiveDialogFooter>
        </ResponsiveDialogContent>
      </ResponsiveDialog>
    </>
  )
}

function MemberAccess({
  member,
  onClose,
}: {
  member: Member
  onClose: () => void
}) {
  const utils = api.useUtils()

  const [orgRoles] = api.access.roles.useSuspenseQuery()
  const [confirmRemove, setConfirmRemove] = React.useState(false)

  const labelFor = (key: string) =>
    orgRoles.find((r) => r.name === key)?.label ?? roleLabel(key)

  const { data, isError, isFetching, isPending, refetch } =
    api.access.memberAccess.useQuery({
      memberId: member.id,
    })

  function refresh() {
    void utils.access.memberAccess.invalidate({ memberId: member.id })
    void utils.access.members.invalidate()
  }

  const removeMember = api.access.removeMember.useMutation({
    onError: (error) => toast.error(error.message),
    onSuccess() {
      toast.success(`${member.name} was removed`)
      void utils.access.members.invalidate()
      setConfirmRemove(false)
      onClose()
    },
  })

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
      <SheetHeader className="border-b px-6 py-5 pr-16 sm:px-8 sm:py-6">
        <SheetTitle className="text-xl normal-case tracking-normal">
          {member.name}
        </SheetTitle>
        <SheetDescription>
          {member.email}
          {member.manageable
            ? " · Manage this member's organization and instance access."
            : " · You can view this member's access but not change it."}
        </SheetDescription>
      </SheetHeader>
      <ScrollArea className="min-h-0 flex-1">
        <div className="space-y-8 px-6 py-6 sm:px-8">
          {isPending ? (
            <div className="space-y-3">
              <Skeleton className="h-6 w-1/3" />
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-6 w-1/3" />
              <Skeleton className="h-16 w-full" />
            </div>
          ) : isError ? (
            <div
              className="rounded-lg space-y-3 border border-destructive/30 bg-destructive/5 p-4"
              role="alert"
            >
              <p className="text-sm font-medium">
                Access details could not be loaded.
              </p>
              <Button
                disabled={isFetching}
                onClick={() => void refetch()}
                size="sm"
                variant="outline"
              >
                Try again
              </Button>
            </div>
          ) : !data ? (
            <p className="text-muted-foreground text-sm">
              Access details are unavailable.
            </p>
          ) : (
            <>
              <Section
                description="The organization role is the member's baseline. Additional roles apply across the organization or to one instance."
                summary={
                  data.bindings.length > 0
                    ? plural(data.bindings.length, "additional role")
                    : undefined
                }
                title="Roles"
              >
                <Row>
                  <div className="min-w-0 flex-1">
                    <span className="font-medium">
                      {memberRoleLabel(member.role)}
                    </span>
                    <p className="text-muted-foreground text-xs">
                      Organization baseline · applies everywhere
                    </p>
                  </div>
                  {member.roleChangeable ? (
                    <BaseRoleControl member={member} onDone={refresh} />
                  ) : null}
                </Row>

                {data.bindings.length === 0 ? (
                  <p className="text-muted-foreground px-1 text-sm">
                    No additional roles assigned.
                  </p>
                ) : null}

                {data.bindings.map((binding) => (
                  <Row key={binding.id}>
                    <div className="min-w-0 flex-1">
                      <span className="font-medium">
                        {labelFor(binding.role)}
                      </span>
                      <p className="text-muted-foreground text-xs leading-relaxed wrap-break-word">
                        {binding.instanceId
                          ? `On ${binding.instanceHostname ?? "a removed instance"}`
                          : "Whole organization"}
                      </p>
                    </div>
                    {member.manageable ? (
                      <RemoveButton
                        disabled={removeBinding.isPending}
                        label={`Remove ${labelFor(binding.role)} from ${binding.instanceId ? (binding.instanceHostname ?? "the removed instance") : "the organization"}`}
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
                description="Allow or deny one permission. A deny takes precedence over any role grant."
                summary={
                  data.overrides.length > 0
                    ? plural(data.overrides.length, "override")
                    : undefined
                }
                title="Overrides"
              >
                {data.overrides.length === 0 ? (
                  <p className="text-muted-foreground px-1 text-sm">
                    No permission overrides.
                  </p>
                ) : null}

                {data.overrides.map((override) => (
                  <Row key={override.id}>
                    <div className="min-w-0 flex-1">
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
                        <span className="font-medium">
                          {permissionLabel(override.permission)}
                        </span>
                      </div>
                      <p className="text-muted-foreground text-xs leading-relaxed whitespace-pre-line wrap-break-word">
                        {override.instanceId
                          ? `On ${override.instanceHostname ?? "a removed instance"}`
                          : "Whole organization"}
                        {override.reason ? ` · ${override.reason}` : ""}
                      </p>
                    </div>
                    {member.manageable ? (
                      <RemoveButton
                        disabled={removeOverride.isPending}
                        label={`Remove ${permissionLabel(override.permission)} override from ${override.instanceId ? (override.instanceHostname ?? "the removed instance") : "the organization"}`}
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
                description="Permissions effective across the organization. Instance-only roles and overrides are not included."
                summary={
                  data.effective.length > 0
                    ? plural(data.effective.length, "permission")
                    : undefined
                }
                title="Effective access"
              >
                {data.effective.length === 0 ? (
                  <p className="rounded-lg text-muted-foreground border border-dashed px-3 py-4 text-sm">
                    Nothing organization-wide.
                  </p>
                ) : (
                  <div className="grid gap-3 sm:grid-cols-2">
                    {groupByResource(data.effective).map((group) => (
                      <section
                        aria-labelledby={`${group.resource}-access-heading`}
                        className="rounded-lg border bg-muted/10 p-4"
                        key={group.resource}
                      >
                        <div className="flex items-center justify-between gap-3">
                          <h4
                            className="font-medium"
                            id={`${group.resource}-access-heading`}
                          >
                            {group.label}
                          </h4>
                          <Badge className="shrink-0" variant="outline">
                            {plural(group.items.length, "permission")}
                          </Badge>
                        </div>
                        <ul className="mt-3 space-y-2">
                          {group.items.map((key) => (
                            <li
                              className="flex items-start gap-2 text-sm"
                              key={key}
                            >
                              <IconCheck
                                aria-hidden="true"
                                className="text-muted-foreground mt-0.5 size-4 shrink-0"
                              />
                              <span>{permissionLabel(key)}</span>
                            </li>
                          ))}
                        </ul>
                      </section>
                    ))}
                  </div>
                )}
              </Section>
            </>
          )}
        </div>
      </ScrollArea>

      {member.manageable ? (
        <SheetFooter className="border-t px-6 py-4 sm:px-8">
          <Button
            className="sm:mr-auto"
            onClick={() => setConfirmRemove(true)}
            variant="destructive"
          >
            <IconUserMinus />
            Remove from organization
          </Button>
        </SheetFooter>
      ) : null}

      <ResponsiveDialog
        onOpenChange={(open) => {
          if (!removeMember.isPending) setConfirmRemove(open)
        }}
        open={confirmRemove}
        variant="alert"
      >
        <ResponsiveDialogContent>
          <ResponsiveDialogHeader>
            <ResponsiveDialogTitle>Remove {member.name}?</ResponsiveDialogTitle>
            <ResponsiveDialogDescription>
              They lose access to this organization and all instances
              immediately. Their extra roles and overrides here are deleted. You
              can invite them back later.
            </ResponsiveDialogDescription>
          </ResponsiveDialogHeader>
          <ResponsiveDialogFooter>
            <ResponsiveDialogCancel disabled={removeMember.isPending}>
              Cancel
            </ResponsiveDialogCancel>
            <ResponsiveDialogAction
              disabled={removeMember.isPending}
              onClick={() => removeMember.mutate({ memberId: member.id })}
              variant="destructive"
            >
              {removeMember.isPending && <Spinner />}
              Remove
            </ResponsiveDialogAction>
          </ResponsiveDialogFooter>
        </ResponsiveDialogContent>
      </ResponsiveDialog>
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
      <SheetContent>
        {member ? (
          <MemberAccess member={member} onClose={() => onOpenChange(false)} />
        ) : null}
      </SheetContent>
    </Sheet>
  )
}
