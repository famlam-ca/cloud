"use client"

import { useRouter } from "next/navigation"
import * as React from "react"

import { api } from "@/lib/api/client"
import { authClient } from "@/lib/auth/client"
import { organizationPath } from "@/lib/organization-path"

export function useSwitchOrganization() {
  const router = useRouter()
  const utils = api.useUtils()
  const [pendingSlug, setPendingSlug] = React.useState<string | null>(null)
  const [error, setError] = React.useState<string | null>(null)

  async function switchTo(slug: string) {
    setPendingSlug(slug)
    setError(null)
    const { error } = await authClient.organization.setActive({
      fetchOptions: { cache: "no-store" },
      organizationSlug: slug,
    })
    if (error) {
      setPendingSlug(null)
      setError(error.message || "Failed to switch organization")
      return false
    }
    await utils.invalidate()
    router.push(organizationPath(slug))
    router.refresh()
    return true
  }

  async function switchToDefault() {
    const fallback =
      (await utils.organization.getDefault
        .fetch(undefined, { staleTime: 0 })
        .catch(() => null)) ??
      (await utils.organization.list.fetch(undefined, { staleTime: 0 }))[0]
    if (fallback && (await switchTo(fallback.slug))) return
    await utils.invalidate()
    router.push("/")
    router.refresh()
  }

  return { error, pendingSlug, switchTo, switchToDefault }
}
