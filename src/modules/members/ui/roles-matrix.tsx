"use client"

import { IconCheck, IconMinus } from "@tabler/icons-react"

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

import {
  ALL_PERMISSIONS,
  resourceLabel,
  resourceOf,
} from "../helpers/permission-meta"

export function RolesMatrix() {
  const [roles] = api.access.roles.useSuspenseQuery()

  return (
    <Card>
      <CardHeader>
        <CardTitle>Roles and permissions</CardTitle>
        <CardDescription>
          What each role grants. Roles are defined by the platform for now; use
          extra roles and overrides on a member for exceptions.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <section
          aria-label="Roles and permissions matrix"
          className="w-full overflow-x-auto focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring **:data-[slot=table-container]:overflow-visible"
        >
          <Table className="min-w-2xl">
            <caption className="sr-only">
              Permissions granted by each organization role
            </caption>
            <TableHeader>
              <TableRow>
                <TableHead scope="col">Permission</TableHead>
                <TableHead scope="col">Applies to</TableHead>
                {roles.map((role) => (
                  <TableHead
                    className="min-w-24 text-center"
                    key={role.name}
                    scope="col"
                  >
                    {role.label}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {ALL_PERMISSIONS.map((key) => {
                const definition = PERMISSIONS[key]
                const scopes: readonly string[] = definition.scopes

                return (
                  <TableRow key={key}>
                    <th
                      className="max-w-md px-3 py-3 text-left align-middle font-normal whitespace-normal"
                      scope="row"
                    >
                      <div className="font-medium">{definition.label}</div>
                      <div className="text-muted-foreground mt-0.5 text-xs leading-relaxed">
                        {resourceLabel(resourceOf(key))} ·{" "}
                        {definition.description}
                      </div>
                    </th>
                    <TableCell className="text-muted-foreground text-xs whitespace-normal">
                      {scopes.includes("instance")
                        ? "Organization or instance"
                        : "Organization"}
                    </TableCell>
                    {roles.map((role) => (
                      <TableCell className="text-center" key={role.name}>
                        {role.permissions.includes(key) ? (
                          <span className="inline-flex items-center gap-1.5">
                            <IconCheck aria-hidden="true" className="size-4" />
                            <span className="sr-only">Granted</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                            <IconMinus aria-hidden="true" className="size-4" />
                            <span className="sr-only">Not granted</span>
                          </span>
                        )}
                      </TableCell>
                    ))}
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        </section>
      </CardContent>
    </Card>
  )
}
