import { requireOrgPermission } from "@/server/permissions/require"

export default async function Page() {
  await requireOrgPermission("activity:read")

  return (
    <main>
      <h1>Page</h1>
    </main>
  )
}
