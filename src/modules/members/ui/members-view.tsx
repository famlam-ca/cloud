"use client"

import { PageBody, PageHeader } from "@/components/page-header"
import { InviteMemberDialog } from "@/modules/invitations/ui/invite-member-dialog"

import { MembersNav } from "./members-nav"

/** Shared shell for every `/members/*` page: header, primary action, sub-nav. */
export function MembersView({ children }: { children: React.ReactNode }) {
  return (
    <PageBody>
      <PageHeader
        actions={<InviteMemberDialog />}
        description="Manage who belongs to this organization, their roles, and what they can access."
        title="Members"
      />
      <MembersNav />
      <div className="min-w-0">{children}</div>
    </PageBody>
  )
}
