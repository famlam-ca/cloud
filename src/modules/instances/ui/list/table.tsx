"use client"

import { formatDate, formatDistanceToNowStrict } from "date-fns"

import { Hint } from "@/components/hint"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { CLOUD_LOCATIONS } from "@/constants/app"
import type { InstanceListItem } from "@/modules/instances/schemas/instance"

import {
  InstanceIdentity,
  InstanceIp,
  InstanceRowActions,
  InstanceStatusBadge,
  ResourceSummary,
  primaryIp,
} from "./parts"

const location = CLOUD_LOCATIONS.at(0)

export function InstanceTable({
  instances,
  slug,
}: {
  instances: InstanceListItem[]
  slug: string
}) {
  return (
    <Table>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead className="pl-4">Instance</TableHead>
          <TableHead>Status</TableHead>
          <TableHead className="hidden lg:table-cell">Resources</TableHead>
          <TableHead>IP address</TableHead>
          <TableHead className="hidden xl:table-cell">Region</TableHead>
          <TableHead className="hidden lg:table-cell">Created</TableHead>
          <TableHead className="w-12 pr-4">
            <span className="sr-only">Actions</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {instances.map((instance) => (
          <TableRow
            className="group/row relative cursor-pointer"
            key={instance.id}
          >
            <TableCell className="max-w-64 py-3 pl-4">
              <InstanceIdentity instance={instance} slug={slug} />
            </TableCell>
            <TableCell>
              <InstanceStatusBadge status={instance.status} />
            </TableCell>
            <TableCell className="hidden lg:table-cell">
              <ResourceSummary className="flex-nowrap" instance={instance} />
            </TableCell>
            <TableCell>
              <InstanceIp ip={primaryIp(instance)} />
            </TableCell>
            <TableCell className="hidden text-muted-foreground xl:table-cell">
              {location && (
                <Hint
                  content={location.location}
                  render={
                    <span className="relative z-10 font-mono text-xs">
                      {location.region}
                    </span>
                  }
                  side="top"
                />
              )}
            </TableCell>
            <TableCell className="hidden text-muted-foreground lg:table-cell">
              {instance.createdAt && (
                <Hint
                  content={formatDate(instance.createdAt, "PPpp")}
                  render={
                    <span className="relative z-10 whitespace-nowrap">
                      {formatDistanceToNowStrict(instance.createdAt, {
                        addSuffix: true,
                      })}
                    </span>
                  }
                  side="top"
                />
              )}
            </TableCell>
            <TableCell className="pr-4 text-right">
              <InstanceRowActions instance={instance} slug={slug} />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}
