"use client"

import { ChevronsUpDown } from "lucide-react"
import { type Control, useWatch } from "react-hook-form"

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { api } from "@/lib/api/client"
import {
  organizationLogoSchema,
  organizationNameSchema,
} from "@/modules/organizations/schemas/organization"

import type { OrgGeneralValues } from "./general-form"

export function OrgPreview({
  control,
}: {
  control: Control<OrgGeneralValues>
}) {
  const [org] = api.organization.get.useSuspenseQuery()
  const [logo, name] = useWatch({ control, name: ["logo", "name"] })

  const shownName = organizationNameSchema.safeParse(name).success
    ? name.trim()
    : org.name
  const shownLogo =
    logo && organizationLogoSchema.safeParse(logo).success ? logo : undefined

  return (
    <Card size="sm">
      <CardHeader>
        <CardTitle>Preview</CardTitle>
        <CardDescription>How members see it in the sidebar.</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="bg-sidebar text-sidebar-foreground ring-sidebar-border flex items-center gap-3 rounded-lg p-2 ring-1">
          <Avatar className="after:border-foreground/5">
            <AvatarImage alt="" src={shownLogo} />
            <AvatarFallback className="bg-primary/10 text-primary font-heading font-semibold uppercase">
              {shownName.charAt(0)}
            </AvatarFallback>
          </Avatar>
          <div className="flex min-w-0 flex-1 flex-col gap-1 leading-none">
            <span className="truncate text-sm font-medium">{shownName}</span>
            <span className="text-muted-foreground truncate text-xs">
              {org.slug}
            </span>
          </div>
          <ChevronsUpDown className="text-muted-foreground size-4 shrink-0" />
        </div>
      </CardContent>
    </Card>
  )
}
