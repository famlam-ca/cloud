"use client"

import { IconRotate, IconTrash } from "@tabler/icons-react"
import * as React from "react"
import { toast } from "sonner"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  ResponsiveDialog,
  ResponsiveDialogAction,
  ResponsiveDialogCancel,
  ResponsiveDialogContent,
  ResponsiveDialogDescription,
  ResponsiveDialogFooter,
  ResponsiveDialogHeader,
  ResponsiveDialogMedia,
  ResponsiveDialogTitle,
} from "@/components/ui/responsive-dialog"
import { ScrollArea } from "@/components/ui/scroll-area"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import { plural } from "@/helpers/plural"
import { api } from "@/lib/api/client"
import { PERMISSIONS, isPermissionKey } from "@/server/permissions/registry"
import type { PermissionKey } from "@/server/permissions/registry"
import { withPrerequisites } from "@/server/permissions/roles"

import {
  dependentsOf,
  groupByResource,
  permissionLabel,
} from "../helpers/permission-meta"

export interface EditableRole {
  assignable: boolean
  bindingCount: number
  defaultPermissions: string[] | null
  description: string | null
  editable: boolean
  kind: "custom" | "system"
  label: string
  modified: boolean
  name: string
  permissions: string[]
}

/** `null` = closed, `"new"` = creating, otherwise the role being viewed/edited. */
export type EditorTarget = EditableRole | "new" | null

function toKeys(values: readonly string[]): PermissionKey[] {
  return values.filter(isPermissionKey)
}

function RoleEditor({
  onClose,
  role,
}: {
  onClose: () => void
  role: EditableRole | null
}) {
  const utils = api.useUtils()
  const formId = React.useId()

  const [ownPermissions] = api.access.forOrg.useSuspenseQuery()

  const held = React.useMemo(
    () => new Set(ownPermissions.permissions),
    [ownPermissions.permissions],
  )

  const isCustom = role === null || role.kind === "custom"
  const canEdit = role === null || role.editable

  const [name, setName] = React.useState(role?.label ?? "")
  const [description, setDescription] = React.useState(role?.description ?? "")
  const [selected, setSelected] = React.useState<Set<PermissionKey>>(
    () => new Set(toKeys(role?.permissions ?? [])),
  )
  const [confirmDelete, setConfirmDelete] = React.useState(false)

  const original = React.useMemo(() => toKeys(role?.permissions ?? []), [role])

  function toggle(key: PermissionKey, checked: boolean) {
    setSelected((current) => {
      if (checked) return new Set(withPrerequisites([...current, key]))
      const next = new Set(current)
      next.delete(key)
      for (const dependent of dependentsOf(key)) next.delete(dependent)
      return next
    })
  }

  function done(message: string) {
    toast.success(message)
    void utils.access.roles.invalidate()
    void utils.access.members.invalidate()
    void utils.access.memberAccess.invalidate()
    void utils.access.forOrg.invalidate()
  }

  const onError = (error: { message: string }) => toast.error(error.message)

  const createRole = api.access.createRole.useMutation({
    onError,
    onSuccess() {
      done("Role created")
      onClose()
    },
  })

  const updateRole = api.access.updateRole.useMutation({
    onError,
    onSuccess() {
      done("Role saved")
      onClose()
    },
  })

  const resetRole = api.access.resetRole.useMutation({
    onError,
    onSuccess() {
      done("Role restored to defaults")
      onClose()
    },
  })

  const deleteRole = api.access.deleteRole.useMutation({
    onError,
    onSuccess() {
      done("Role deleted")
      onClose()
    },
  })

  const pending =
    createRole.isPending ||
    updateRole.isPending ||
    resetRole.isPending ||
    deleteRole.isPending

  const groups = groupByResource([...Object.keys(PERMISSIONS)])
  const trimmedName = name.trim()
  const valid = selected.size > 0 && (!isCustom || trimmedName.length > 0)

  function submit(e: React.SyntheticEvent) {
    e.preventDefault()
    if (!canEdit || !valid) return

    const permissions = [...selected]

    if (role === null) {
      createRole.mutate({
        description: description.trim() || null,
        name: trimmedName,
        permissions,
      })
      return
    }

    updateRole.mutate({
      description: isCustom ? description.trim() || null : undefined,
      key: role.name,
      name: isCustom ? trimmedName : undefined,
      permissions,
    })
  }

  const title = role === null ? "New Role" : role.label

  return (
    <form className="flex flex-1 min-h-0 flex-col" onSubmit={submit}>
      <SheetHeader className="border-b px-6 py-5 pr-16 sm:px-8 sm:py-6">
        <SheetTitle className="text-xl normal-case tracking-normal">
          {title}
        </SheetTitle>
        <SheetDescription>
          {role === null
            ? "Pick what this role grants. Assign it to members from their access panel"
            : !role.editable
              ? `${role.label} always has full access and cannot be changed.`
              : role.kind === "system"
                ? "A built-in role. Changes apply to this organization only."
                : "A custom role. Changes apply to everyone who has it."}
        </SheetDescription>
      </SheetHeader>

      <ScrollArea className="flex-1 min-h-0">
        <div className="space-y-8 px-6 py-6 sm:px-8">
          {isCustom ? (
            <div className="space-y-4">
              <Field>
                <FieldLabel htmlFor={`${formId}-name`}>Name</FieldLabel>
                <Input
                  autoComplete="off"
                  disabled={!canEdit}
                  id={`${formId}-name`}
                  maxLength={40}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Network editor"
                  value={name}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor={`${formId}-description`}>
                  Description
                </FieldLabel>
                <Textarea
                  disabled={!canEdit}
                  id={`${formId}-description`}
                  maxLength={200}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Optional"
                  value={description}
                />
                <FieldDescription>
                  Shown to admins when assigning the role.
                </FieldDescription>
              </Field>
            </div>
          ) : null}

          <div className="space-y-5">
            <div className="flex items-center justify-between gap-4 border-b pb-3">
              <div>
                <h3 className="text-base font-semibold">Permissions</h3>
                <p className="text-muted-foreground text-sm leading-relaxed">
                  Turning one on also turns on the permissions it needs.
                  Permissions you do not hold yourself can not be added.
                </p>
              </div>
              <Badge className="shrink-0" variant="outline">
                {plural(selected.size, "permission")}
              </Badge>
            </div>

            {groups.map((group) => (
              <fieldset className="space-y-2" key={group.resource}>
                <legend className="text-sm font-medium">{group.label}</legend>
                <div className="grid gap-2 sm:grid-cols-2">
                  {group.items.map((item) => {
                    const key = item as PermissionKey
                    const definition = PERMISSIONS[key]
                    const checked = selected.has(key)
                    const lacking = !held.has(key) && !original.includes(key)
                    const disabled = !canEdit || pending || lacking

                    return (
                      <label
                        className="rounded-lg bg-muted/10 flex items-start gap-3 border p-3 text-sm has-disabled:opacity-60"
                        htmlFor={`${formId}-${key}`}
                        key={key}
                      >
                        <Checkbox
                          checked={checked}
                          disabled={disabled}
                          id={`${formId}-${key}`}
                          onCheckedChange={(next) => toggle(key, next)}
                        />
                        <span className="min-w-0">
                          <span className="block font-medium">
                            {permissionLabel(key)}
                          </span>
                          <span className="text-muted-foreground block text-xs leading-relaxed">
                            {definition.description}
                            {lacking
                              ? " (you do not have this permission)"
                              : ""}
                          </span>
                        </span>
                      </label>
                    )
                  })}
                </div>
              </fieldset>
            ))}
          </div>
        </div>
      </ScrollArea>

      <SheetFooter className="border-t px-6 py-4 sm:px-8">
        <div className="flex w-full flex-wrap items-center justify-between gap-3">
          <div className="flex gap-2">
            {role?.kind === "custom" && role.editable ? (
              <Button
                disabled={pending}
                onClick={() => setConfirmDelete(true)}
                type="button"
                variant="destructive"
              >
                <IconTrash />
                Delete
              </Button>
            ) : null}
            {role?.kind === "system" && role.editable && role.modified ? (
              <Button
                disabled={pending}
                onClick={() => resetRole.mutate({ key: role.name })}
                type="button"
                variant="outline"
              >
                {resetRole.isPending ? <Spinner /> : <IconRotate />}
                Restore defaults
              </Button>
            ) : null}
          </div>
          <div className="ml-auto flex gap-2">
            <Button
              disabled={pending}
              onClick={onClose}
              type="button"
              variant="ghost"
            >
              {canEdit ? "Cancel" : "Close"}
            </Button>
            {canEdit ? (
              <Button disabled={!valid || pending} type="submit">
                {createRole.isPending || updateRole.isPending ? (
                  <Spinner />
                ) : null}
                {role === null ? "Create role" : "Save changes"}
              </Button>
            ) : null}
          </div>
        </div>
      </SheetFooter>

      {role?.kind === "custom" ? (
        <ResponsiveDialog
          onOpenChange={setConfirmDelete}
          open={confirmDelete}
          variant="alert"
        >
          <ResponsiveDialogContent>
            <ResponsiveDialogHeader>
              <ResponsiveDialogMedia variant="destructive">
                <IconTrash />
              </ResponsiveDialogMedia>
              <ResponsiveDialogTitle>
                Delete &quot;{role.label}&quot;?
              </ResponsiveDialogTitle>
              <ResponsiveDialogDescription>
                {role.bindingCount > 0
                  ? `It will be removed from ${plural(role.bindingCount, "assignment")}, and those members lose what it granted.`
                  : "Nobody has this role right now."}{" "}
                This cannot be undone.
              </ResponsiveDialogDescription>
            </ResponsiveDialogHeader>
            <ResponsiveDialogFooter>
              <ResponsiveDialogCancel disabled={deleteRole.isPending}>
                Cancel
              </ResponsiveDialogCancel>
              <ResponsiveDialogAction
                disabled={deleteRole.isPending}
                onClick={() => deleteRole.mutate({ key: role.name })}
                variant="destructive"
              >
                {deleteRole.isPending && <Spinner />}
                Delete
              </ResponsiveDialogAction>
            </ResponsiveDialogFooter>
          </ResponsiveDialogContent>
        </ResponsiveDialog>
      ) : null}
    </form>
  )
}

export function RoleEditorSheet({
  onOpenChange,
  target,
}: {
  onOpenChange: (open: boolean) => void
  target: EditorTarget
}) {
  return (
    <Sheet onOpenChange={onOpenChange} open={target !== null}>
      <SheetContent className="data=[side=right]:w-full data-[side=right]:sm:max-w-2xl">
        {target ? (
          <RoleEditor
            key={target === "new" ? "new" : target.name}
            onClose={() => onOpenChange(false)}
            role={target === "new" ? null : target}
          />
        ) : null}
      </SheetContent>
    </Sheet>
  )
}
