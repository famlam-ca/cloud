import { HydrateClient, api } from "@/lib/api/server"
import { MembersView } from "@/modules/members/ui/members-view"

export default async function Layout({
  children,
}: LayoutProps<"/orgs/[slug]/members">) {
  const { permissions } = await api.access.forOrg()

  // Pages call `requireOrgPermission`, which renders `forbidden.tsx` inside
  // this layout. Skip the header and tabs so the denial stands on its own.
  if (!permissions.includes("access:read")) return children

  await Promise.all([
    api.access.forOrg.prefetch(),
    api.access.members.prefetch(),
    api.invitation.list.prefetch(),
  ])

  return (
    <HydrateClient>
      <MembersView>{children}</MembersView>
    </HydrateClient>
  )
}
