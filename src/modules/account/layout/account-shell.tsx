"use client"

import { IconMail, IconSettings, IconUser } from "@tabler/icons-react"
import { usePathname } from "next/navigation"

import { PageBody, PageHeader } from "@/components/page-header"
import { PageTabs } from "@/components/page-tabs"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { initials } from "@/helpers/initials"
import { api } from "@/lib/api/client"
import type { User } from "@/server/auth/utils"

export function AccountShell({
  children,
  user,
}: {
  children: React.ReactNode
  user: Pick<User, "email" | "image" | "name">
}) {
  const pathname = usePathname()
  const { data: invitations } = api.invitation.mine.useQuery()

  return (
    <PageBody>
      <PageHeader
        description={user.email}
        media={
          <Avatar className="size-12 md:size-14">
            <AvatarImage alt={user.name} src={user.image || undefined} />
            <AvatarFallback className="bg-primary/10 text-primary font-heading text-lg font-semibold">
              {initials(user.name)}
            </AvatarFallback>
          </Avatar>
        }
        title={user.name}
      />
      <PageTabs
        label="Your account"
        tabs={[
          {
            active: pathname.startsWith("/u/account"),
            href: "/u/account",
            icon: IconUser,
            label: "Account",
          },
          {
            active: pathname.startsWith("/u/settings"),
            href: "/u/settings",
            icon: IconSettings,
            label: "Settings",
          },
          {
            active: pathname.startsWith("/u/invitations"),
            count: invitations?.length,
            href: "/u/invitations",
            icon: IconMail,
            label: "Invitations",
          },
        ]}
      />
      <div className="min-w-0">{children}</div>
    </PageBody>
  )
}
