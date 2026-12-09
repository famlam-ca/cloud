import { HydrateClient, api } from "@/lib/api/server"
import { AccountShell } from "@/modules/account/layout/account-shell"
import { requireSession } from "@/server/auth/utils"

export default async function Layout({
  children,
}: {
  children: React.ReactNode
}) {
  const session = await requireSession()
  await api.invitation.mine.prefetch()

  return (
    <HydrateClient>
      <AccountShell user={session.user}>{children}</AccountShell>
    </HydrateClient>
  )
}
