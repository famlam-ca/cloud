"use client"

import { IconCheck, IconMinus } from "@tabler/icons-react"
import * as React from "react"

import {
  Card,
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
import { api } from "@/lib/api/client"
import { PERMISSIONS } from "@/server/permissions/registry"
import type { PermissionKey } from "@/server/permissions/registry"

import { ALL_PERMISSIONS, groupByResource } from "../helpers/permission-meta"

export function RolesMatrix() {
  const [roles] = api.access.roles.useSuspenseQuery()

  const groups = groupByResource(ALL_PERMISSIONS)

  return (
    <Card>
      <CardHeader>
        <CardTitle>Roles and permissions</CardTitle>
        <CardDescription>What each role grants, side by side.</CardDescription>
      </CardHeader>
      <CardContent>
        <section
          aria-label="Roles and permissions matrix"
          className="w-full overflow-x-auto rounded-md border focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring **:data-[slot=table-container]:overflow-visible"
        >
          <Table className="min-w-xl">
            <caption className="sr-only">
              Permissions granted by each organization role
            </caption>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead
                  className="bg-card sticky left-0 z-10 px-3"
                  scope="col"
                >
                  Permission
                </TableHead>
                <TableHead className="hidden px-3 lg:table-cell" scope="col">
                  Applies to
                </TableHead>
                {roles.map((role) => (
                  <TableHead
                    className="min-w-20 px-3 text-center"
                    key={role.name}
                    scope="col"
                  >
                    {role.label}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {groups.map((group) => (
                <React.Fragment key={group.resource}>
                  <TableRow className="bg-muted/50 hover:bg-muted/50">
                    <th
                      className="px-3 py-1.5 text-left text-xs font-semibold tracking-wide uppercase"
                      colSpan={roles.length + 2}
                      scope="rowgroup"
                    >
                      <span className="sticky left-3">{group.label}</span>
                    </th>
                  </TableRow>
                  {group.items.map((item) => {
                    const key = item as PermissionKey
                    const definition = PERMISSIONS[key]
                    const scopes: readonly string[] = definition.scopes
                    const appliesTo = scopes.includes("instance")
                      ? "Organization or instance"
                      : "Organization"

                    return (
                      <TableRow key={key}>
                        <th
                          className="bg-card sticky left-0 z-10 max-w-xs px-3 py-2.5 text-left align-middle font-normal whitespace-normal sm:max-w-md"
                          scope="row"
                        >
                          <div className="font-medium">{definition.label}</div>
                          <div className="text-muted-foreground mt-0.5 text-xs leading-relaxed">
                            {definition.description}
                            <span className="lg:hidden"> · {appliesTo}</span>
                          </div>
                        </th>
                        <TableCell className="text-muted-foreground hidden px-3 text-xs whitespace-normal lg:table-cell">
                          {appliesTo}
                        </TableCell>
                        {roles.map((role) => (
                          <TableCell
                            className="px-3 text-center"
                            key={role.name}
                          >
                            {role.permissions.includes(key) ? (
                              <span className="text-primary inline-flex items-center">
                                <IconCheck
                                  aria-hidden="true"
                                  className="size-4"
                                />
                                <span className="sr-only">Granted</span>
                              </span>
                            ) : (
                              <span className="text-muted-foreground/60 inline-flex items-center">
                                <IconMinus
                                  aria-hidden="true"
                                  className="size-4"
                                />
                                <span className="sr-only">Not granted</span>
                              </span>
                            )}
                          </TableCell>
                        ))}
                      </TableRow>
                    )
                  })}
                </React.Fragment>
              ))}
            </TableBody>
          </Table>
        </section>
      </CardContent>
    </Card>
  )
}
