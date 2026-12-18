"use client"

import { IconCirclePlus } from "@tabler/icons-react"
import Link from "next/link"

import { PageHeader } from "@/components/page-header"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { api } from "@/lib/api/client"
import { organizationPath } from "@/lib/organization-path"

/**
 * Whether to offer creating an instance. Never suspends or throws, so the list
 * still works when the permissions fail to load.
 */
export function useCanCreateInstance() {
  const { data, isPending } = api.access.forOrg.useQuery()
  const canCreate =
    data !== undefined &&
    data.permissions.includes("instance:create") &&
    data.permissions.includes("sshKey:read")

  return { canCreate, isPending }
}

export function CreateInstanceButton({
  label,
  slug,
}: {
  label: string
  slug: string
}) {
  return (
    <Button
      nativeButton={false}
      render={<Link href={organizationPath(slug, "instances/create")} />}
    >
      <IconCirclePlus /> {label}
    </Button>
  )
}

/** Title and create button, shared by the list and its loading skeleton. */
export function InstanceListHeader({ slug }: { slug: string }) {
  const { canCreate, isPending } = useCanCreateInstance()

  return (
    <PageHeader
      actions={
        isPending ? (
          <Skeleton className="h-10 w-41 rounded-xl" />
        ) : (
          canCreate && <CreateInstanceButton label="New instance" slug={slug} />
        )
      }
      description="Your virtual machines, their status and how to reach them."
      title="Instances"
    />
  )
}
