"use client"

import { Card } from "@/components/ui/card"
import { InviteMemberDialog } from "@/modules/invitations/ui/invite-member-dialog"

import { MembersNav } from "./members-nav"

/** Shared shell for every `/members/*` page: header, primary action, sub-nav. */
export function MembersView({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-4">
      <Card className="gap-6 pb-0">
        <header className="flex flex-wrap items-end justify-between gap-4 px-(--card-spacing)">
          <div className="min-w-0 space-y-1">
            <h1 className="font-heading text-2xl font-semibold tracking-wider uppercase">
              Members
            </h1>
            <p className="text-muted-foreground text-sm">
              Manage who belongs to this organization, their roles, and what
              they can access.
            </p>
          </div>
          <InviteMemberDialog />
        </header>
        <div className="px-(--card-spacing)">
          <MembersNav />
        </div>
      </Card>
      <div className="min-w-0">{children}</div>
    </div>
  )
}
