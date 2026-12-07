"use client"

import { IconEye, IconMailPlus, IconShieldLock } from "@tabler/icons-react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import * as React from "react"

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { initials } from "@/helpers/initials"
import { plural } from "@/helpers/plural"
import { api } from "@/lib/api/client"

import { memberRoleLabel } from "../helpers/permission-meta"
import { MemberAccessSheet } from "./member-access-sheet"

export function MembersList() {
  const pathname = usePathname()

  const [members] = api.access.members.useSuspenseQuery()
  const [selectedId, setSelectedId] = React.useState<string | null>(null)

  const selected = members.find((member) => member.id === selectedId) ?? null

  return (
    <>
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle>Members</CardTitle>
            <div className="flex items-center gap-2">
              <Badge variant="outline">
                {plural(members.length, "member")}
              </Badge>
              <Button
                nativeButton={false}
                render={<Link href={`${pathname}/invitations`} />}
                variant="outline"
              >
                <IconMailPlus />
                Invitations
              </Button>
            </div>
          </div>
          <CardDescription>
            Review each member&apos;s baseline role and additional access.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {members.length === 0 ? (
            <p className="text-muted-foreground rounded-md border border-dashed px-4 py-8 text-center text-sm">
              No members to show.
            </p>
          ) : (
            <div className="divide-y">
              {members.map((member) => (
                <div
                  className="flex flex-wrap items-center gap-x-4 gap-y-3 py-4 first:pt-0 last:pb-0"
                  key={member.id}
                >
                  <Avatar>
                    <AvatarImage
                      alt={member.name}
                      src={member.image ?? undefined}
                    />
                    <AvatarFallback>{initials(member.name)}</AvatarFallback>
                  </Avatar>

                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="truncate font-medium">
                        {member.name}
                      </span>
                      <Badge variant="secondary">
                        {memberRoleLabel(member.role)}
                      </Badge>
                    </div>
                    <p className="text-muted-foreground truncate text-xs">
                      {member.email}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-1.5 text-xs">
                    <Badge variant="outline">
                      {plural(member.bindingCount, "extra role")}
                    </Badge>
                    <Badge variant="outline">
                      {plural(member.overrideCount, "override")}
                    </Badge>
                  </div>

                  <Button
                    aria-label={`${member.manageable ? "Manage" : "View"} access for ${member.name}`}
                    className="w-full sm:w-auto"
                    onClick={() => setSelectedId(member.id)}
                    variant="outline"
                  >
                    {member.manageable ? <IconShieldLock /> : <IconEye />}
                    {member.manageable ? "Manage access" : "View access"}
                  </Button>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <MemberAccessSheet
        member={selected}
        onOpenChange={(open) => {
          if (!open) setSelectedId(null)
        }}
      />
    </>
  )
}
