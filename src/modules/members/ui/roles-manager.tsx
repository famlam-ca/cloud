"use client"

import { IconEye, IconPencil, IconPlus } from "@tabler/icons-react"
import * as React from "react"

import { Badge } from "@/components/ui/badge"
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { plural } from "@/helpers/plural"
import { api } from "@/lib/api/client"

import { RoleEditorSheet } from "./role-editor-sheet"
import type { EditorTarget } from "./role-editor-sheet"

export function RolesManager() {
  const [roles] = api.access.roles.useSuspenseQuery()
  const [ownAccess] = api.access.forOrg.useSuspenseQuery()
  const [target, setTarget] = React.useState<EditorTarget>(null)

  const canManage = ownAccess.permissions.includes("access:manage")

  // Keep the open editor in sync after a save refreshes the list.
  const current =
    target === null || target === "new"
      ? target
      : (roles.find((role) => role.name === target.name) ?? null)

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>Roles</CardTitle>
          <CardDescription>
            Built-in roles can be adjusted for this organization. Custom roles
            are assigned to members from their access panel, across the whole
            organization or on a single instance.
          </CardDescription>
          {canManage ? (
            <CardAction>
              <Button onClick={() => setTarget("new")} size="sm">
                <IconPlus />
                New role
              </Button>
            </CardAction>
          ) : null}
        </CardHeader>
        <CardContent>
          <div className="overflow-hidden rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="px-3">Role</TableHead>
                  <TableHead className="hidden px-3 sm:table-cell">
                    Type
                  </TableHead>
                  <TableHead className="hidden px-3 text-right md:table-cell">
                    Permissions
                  </TableHead>
                  <TableHead className="hidden px-3 text-right md:table-cell">
                    Assignments
                  </TableHead>
                  <TableHead className="w-0 px-3">
                    <span className="sr-only">Actions</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {roles.map((role) => {
                  const editable = canManage && role.editable
                  return (
                    <TableRow key={role.name}>
                      <TableCell className="max-w-0 px-3 py-2.5 whitespace-normal">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <span className="font-medium">{role.label}</span>
                          <span className="flex gap-1 sm:hidden">
                            <RoleKindBadges
                              kind={role.kind}
                              modified={role.modified}
                            />
                          </span>
                        </div>
                        <p className="text-muted-foreground truncate text-xs">
                          {role.description ??
                            (role.kind === "system"
                              ? "Built-in role"
                              : "Custom role")}
                        </p>
                        <p className="text-muted-foreground text-xs md:hidden">
                          {plural(role.permissions.length, "permission")}
                          {role.bindingCount > 0
                            ? ` · ${plural(role.bindingCount, "assignment")}`
                            : ""}
                        </p>
                      </TableCell>
                      <TableCell className="hidden px-3 sm:table-cell">
                        <div className="flex gap-1">
                          <RoleKindBadges
                            kind={role.kind}
                            modified={role.modified}
                          />
                        </div>
                      </TableCell>
                      <TableCell className="hidden px-3 text-right tabular-nums md:table-cell">
                        {role.permissions.length}
                      </TableCell>
                      <TableCell className="text-muted-foreground hidden px-3 text-right tabular-nums md:table-cell">
                        {role.bindingCount}
                      </TableCell>
                      <TableCell className="px-3 text-right">
                        <Button
                          aria-label={`${editable ? "Edit" : "View"} ${role.label}`}
                          onClick={() => setTarget(role)}
                          size="sm"
                          variant="outline"
                        >
                          {editable ? <IconPencil /> : <IconEye />}
                          <span className="hidden sm:inline">
                            {editable ? "Edit" : "View"}
                          </span>
                        </Button>
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      <RoleEditorSheet
        onOpenChange={(open) => {
          if (!open) setTarget(null)
        }}
        target={
          current !== "new" && current !== null && !canManage
            ? { ...current, editable: false }
            : current
        }
      />
    </>
  )
}

function RoleKindBadges({
  kind,
  modified,
}: {
  kind: "custom" | "system"
  modified: boolean
}) {
  return (
    <>
      <Badge variant={kind === "custom" ? "secondary" : "outline"}>
        {kind === "custom" ? "Custom" : "Built-in"}
      </Badge>
      {modified ? <Badge variant="warning">Modified</Badge> : null}
    </>
  )
}
