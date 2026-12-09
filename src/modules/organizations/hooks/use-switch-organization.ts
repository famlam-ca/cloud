"use client"

import { useRouter } from "next/navigation"
import * as React from "react"
import { toast } from "sonner"

import { api } from "@/lib/api/client"
import { authClient } from "@/lib/auth/client"
import { organizationPath } from "@/lib/organization-path"

/**
 * Makes an organization the session's active one, then opens it. Visiting
 * `/orgs/<slug>` alone does not change which organization the API acts on.
 */
export function useSwitchOrganization() {
  const router = useRouter()
  const utils = api.useUtils()
  const [pendingSlug, setPendingSlug] = React.useState<string | null>(null)

  async function switchTo(slug: string) {
    setPendingSlug(slug)
    const { error } = await authClient.organization.setActive({
      fetchOptions: { cache: "no-store" },
      organizationSlug: slug,
    })
    if (error) {
      setPendingSlug(null)
      toast.error(error.message || "Failed to switch organization")
      return
    }
    await utils.invalidate()
    router.push(organizationPath(slug))
    router.refresh()
  }

  return { pendingSlug, switchTo }
}
