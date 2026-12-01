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
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Permission</TableHead>
              <TableHead>Applies to</TableHead>
              {roles.map((role) => (
                <TableHead className="text-center" key={role.name}>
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
                  <TableCell>
                    <div className="font-medium">{definition.label}</div>
                    <div className="text-muted-foreground text-xs">
                      {resourceLabel(resourceOf(key))} -{" "}
                      {definition.description}
                    </div>
                  </TableCell>
                  <TableCell className="text-muted-foreground text-xs">
                    {scopes.includes("instance")
                      ? "Organization or instance"
                      : "Organization"}
                  </TableCell>
                  {roles.map((role) => (
                    <TableCell className="text-center" key={role.name}>
                      {role.permissions.includes(key) ? (
                        <IconCheck
                          aria-label="Granted"
                          className="mx-auto size-4"
                        />
                      ) : (
                        <IconMinus
                          aria-label="Not granted"
                          className="mx-auto size-4 text-muted-foreground"
                        />
                      )}
                    </TableCell>
                  ))}
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  )
}
