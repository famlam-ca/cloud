"use client"

import { IconEye, IconShieldLock } from "@tabler/icons-react"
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
  const [members] = api.access.members.useSuspenseQuery()
  const [selectedId, setSelectedId] = React.useState<string | null>(null)

  const selected = members.find((member) => member.id === selectedId) ?? null

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>Members</CardTitle>
          <CardDescription>
            A member&apos;s organization role sets their baseline. Extra roles
            and overrides can widen or narrow it, for everything or for a single
            instance.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="divide-y">
            {members.map((member) => (
              <div
                className="flex flex-wrap items-center gap-3 py-3"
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
                  <div className="flex items-center gap-2">
                    <span className="truncate font-medium">{member.name}</span>
                    <Badge variant="secondary">
                      {memberRoleLabel(member.role)}
                    </Badge>
                  </div>
                  <p className="text-muted-foreground truncate text-xs">
                    {member.email}
                  </p>
                </div>

                <p className="text-muted-foreground text-xs">
                  {plural(member.bindingCount, "extra role")} -{" "}
                  {plural(member.overrideCount, "override")}
                </p>

                <Button
                  onClick={() => setSelectedId(member.id)}
                  size="sm"
                  variant="outline"
                >
                  {member.manageable ? <IconShieldLock /> : <IconEye />}
                  {member.manageable ? "Manage access" : "View access"}
                </Button>
              </div>
            ))}
          </div>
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
