"use client"

import { IconEye, IconPencil, IconPlus } from "@tabler/icons-react"
import * as React from "react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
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
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle>Roles</CardTitle>
            {canManage ? (
              <Button onClick={() => setTarget("new")} size="sm">
                <IconPlus />
                New role
              </Button>
            ) : null}
          </div>
          <CardDescription>
            Built-in roles can be adjusted for this organization. Custom roles
            are assigned to members from their access panel, across the whole
            organization or on a single instance.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="divide-y">
            {roles.map((role) => (
              <div
                className="flex flex-wrap items-center gap-x-4 gap-y-3 py-4 first:pt-0 last:pb-0"
                key={role.name}
              >
                <div className="flex-1 min-h-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="truncate font-medium">{role.label}</span>
                    {role.kind === "custom" ? (
                      <Badge variant="secondary">Custom</Badge>
                    ) : null}
                    {role.modified ? (
                      <Badge variant="outline">Modified</Badge>
                    ) : null}
                  </div>
                  <p className="text-muted-foreground truncate text-xs">
                    {role.description ??
                      `${plural(role.permissions.length, "permission")}${
                        role.bindingCount > 0
                          ? ` · ${plural(role.bindingCount, "assignment")}`
                          : ""
                      }`}
                  </p>
                </div>

                <Button
                  aria-label={`${canManage && role.editable ? "Edit" : "View"} ${role.label}`}
                  className="w-full sm:w-auto"
                  onClick={() => setTarget(role)}
                  variant="outline"
                >
                  {canManage && role.editable ? <IconPencil /> : <IconEye />}
                  {canManage && role.editable ? "Edit" : "View"}
                </Button>
              </div>
            ))}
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
