"use client"

import {
  IconEdit,
  IconPlus,
  IconStar,
  IconStarFilled,
  IconTrash,
} from "@tabler/icons-react"
import type { Organization } from "better-auth/plugins"
import { cn } from "cn"
import { ChevronsUpDown } from "lucide-react"
import { usePathname, useRouter } from "next/navigation"
import * as React from "react"
import { toast } from "sonner"

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar"
import { Spinner } from "@/components/ui/spinner"
import { useIsMobile } from "@/hooks/use-mobile"
import { api } from "@/lib/api/client"
import { authClient } from "@/lib/auth/client"
import { CreateOrgModal } from "@/modules/organizations/ui/modals/create-modal"
import { DeleteOrgModal } from "@/modules/organizations/ui/modals/delete-modal"
import { UpdateOrgModal } from "@/modules/organizations/ui/modals/update-modal"

type OrganizationSummary = Pick<Organization, "id" | "name" | "slug" | "logo">

const RESOURCE_SECTIONS = new Set(["activity", "instances"])
const STATIC_RESOURCE_CHILDREN = new Set(["create"])

function getSwitchPath(pathname: string, targetSlug: string) {
  const [orgs, , ...rest] = pathname.split("/").filter(Boolean)
  if (orgs !== "orgs") return `/orgs/${targetSlug}`

  const [section, child] = rest
  const keep =
    section &&
    RESOURCE_SECTIONS.has(section) &&
    child &&
    !STATIC_RESOURCE_CHILDREN.has(child)
      ? [section]
      : rest

  return ["", "orgs", targetSlug, ...keep].join("/")
}

interface OrgSwitcherProps {
  org: OrganizationSummary
}

interface OrgInfoProps extends OrgSwitcherProps {
  isActive?: boolean
  showControls?: boolean
}

function OrgInfo({
  isActive = false,
  org,
  showControls = false,
}: OrgInfoProps) {
  const utils = api.useUtils()
  const isMobile = useIsMobile()

  const [openUpdateOrg, setOpenUpdateOrg] = React.useState(false)
  const [openDeleteOrg, setOpenDeleteOrg] = React.useState(false)

  const defaultOrg = api.organization.getDefault.useQuery()
  const setDefaultOrg = api.organization.setDefault.useMutation({
    // oxlint-disable perfectionist/sort-objects -- onMutate must appear before onError for TContext inference
    async onMutate() {
      await utils.organization.getDefault.cancel()
      const previousDefaultOrg = utils.organization.getDefault.getData()
      utils.organization.getDefault.setData(undefined, {
        id: org.id,
        logo: org.logo ?? null,
        name: org.name,
        slug: org.slug,
      })
      return { previousDefaultOrg }
    },
    onError(error, _input, ctx) {
      if (ctx?.previousDefaultOrg) {
        utils.organization.getDefault.setData(undefined, ctx.previousDefaultOrg)
      }
      toast.error(error.message)
    },
    onSettled() {
      void utils.organization.list.invalidate()
      void utils.organization.getDefault.invalidate()
    },
    // oxlint-enable perfectionist/sort-objects
  })

  return (
    <div className="relative flex w-full min-w-0 items-center gap-3">
      <Avatar className="shrink-0 after:border-foreground/5">
        <AvatarImage alt={org.name} src={org.logo || undefined} />
        <AvatarFallback className="bg-primary/10 text-primary font-heading font-semibold uppercase">
          {org.name.charAt(0)}
        </AvatarFallback>
      </Avatar>
      <div className="flex min-w-0 flex-1 flex-col gap-1 leading-none normal-case tracking-normal">
        <span
          className="text-foreground truncate text-sm font-medium"
          title={org.name}
        >
          {org.name}
        </span>
        <span className="text-muted-foreground truncate text-xs font-normal">
          {org.slug}
        </span>
      </div>
      {showControls && (
        <>
          <span
            aria-hidden="true"
            className={cn(
              "pointer-events-none absolute -inset-y-2 -right-3 z-10 w-35 rounded-md bg-linear-to-l from-(--row-bg) via-(--row-bg) via-75% to-transparent opacity-0 group-hover:opacity-100 group-focus-within:opacity-100",
              isActive
                ? "[--row-bg:color-mix(in_oklab,var(--color-primary)_5%,var(--color-popover))] group-data-highlighted:[--row-bg:color-mix(in_oklab,var(--color-primary)_10%,var(--color-popover))]"
                : "[--row-bg:var(--color-popover)] group-data-highlighted:[--row-bg:color-mix(in_oklab,var(--color-foreground)_10%,var(--color-popover))]",
              isMobile && "opacity-100",
            )}
          />
          <span
            className={cn(
              "absolute inset-y-0 right-0 z-20 flex items-center pl-8 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100",
              isMobile && "opacity-100",
            )}
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
            role="presentation"
          >
            <Button
              className="relative z-10"
              onClick={() => setDefaultOrg.mutate({ organizationId: org.id })}
              size="icon-sm"
              variant="ghost"
            >
              {defaultOrg.data?.id === org.id ? (
                <IconStarFilled className="text-yellow-500 dark:text-yellow-400" />
              ) : (
                <IconStar />
              )}
              <span className="sr-only">
                {defaultOrg.data?.id === org.id
                  ? "Default organization"
                  : "Set as default organization"}
              </span>
            </Button>
            <UpdateOrgModal
              onOpenChange={setOpenUpdateOrg}
              open={openUpdateOrg}
              org={{
                id: org.id,
                logo: org.logo,
                name: org.name,
              }}
              render={
                <Button
                  className="relative z-10"
                  size="icon-sm"
                  variant="ghost"
                >
                  <IconEdit />
                  <span className="sr-only">Update Organization</span>
                </Button>
              }
            />
            <DeleteOrgModal
              onOpenChange={setOpenDeleteOrg}
              open={openDeleteOrg}
              org={{ id: org.id }}
              render={
                <Button
                  className="relative z-10 text-destructive! dark:text-destructive! hover:text-destructive hover:bg-destructive/10 focus:text-destructive focus:bg-destructive/10 dark:hover:bg-destructive/20 dark:focus:text-destructive dark:focus:bg-destructive/20"
                  size="icon-sm"
                  variant="ghost"
                >
                  <IconTrash />
                  <span className="sr-only">Delete Organization</span>
                </Button>
              }
            />
          </span>
        </>
      )}
    </div>
  )
}

export function OrgSwitcher({ org: activeOrgFromProps }: OrgSwitcherProps) {
  const router = useRouter()
  const utils = api.useUtils()
  const pathname = usePathname()
  const isMobile = useIsMobile()

  const [open, setOpen] = React.useState(false)
  const [isLoading, setIsLoading] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [openCreateOrg, setOpenCreateOrg] = React.useState(false)
  const [activeOrg, setActiveOrg] =
    React.useState<OrganizationSummary>(activeOrgFromProps)

  const {
    data: organizations,
    error: queryError,
    isPending,
  } = api.organization.list.useQuery(undefined, {
    enabled: open,
  })

  const orgs = organizations || []

  async function switchOrganization(orgSlug: string) {
    if (orgSlug === activeOrg?.slug) return

    setIsLoading(true)
    setError(null)

    const { error } = await authClient.organization.setActive({
      fetchOptions: { cache: "no-store" },
      organizationSlug: orgSlug,
    })

    if (error) {
      setError(error.message || "Failed to switch organization")
    } else {
      const nextOrg = orgs.find((org) => org.slug === orgSlug)
      if (nextOrg) setActiveOrg(nextOrg)
      // TODO: Scope this correctly if it causes load time issues.
      await utils.invalidate()
      router.push(getSwitchPath(pathname, orgSlug))
    }
  }

  React.useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect
    if (activeOrgFromProps) setActiveOrg(activeOrgFromProps)
  }, [activeOrgFromProps])

  return (
    <SidebarGroup>
      <SidebarGroupContent>
        <SidebarMenu>
          <SidebarMenuItem>
            <DropdownMenu
              onOpenChange={(next) => {
                setOpen(next)
                if (!next) setError(null)
              }}
              open={open}
            >
              <DropdownMenuTrigger
                render={
                  <SidebarMenuButton
                    className="bg-card ring-foreground/5 hover:ring-primary/30 data-popup-open:ring-primary/30 h-13 rounded-xl px-2.5 shadow-lg ring-1 transition-shadow hover:bg-card hover:shadow-md data-popup-open:bg-card group-data-[collapsible=icon]:rounded-lg group-data-[collapsible=icon]:shadow-none group-data-[collapsible=icon]:ring-0"
                    size="lg"
                    tooltip={activeOrg.name}
                  />
                }
              >
                <OrgInfo org={activeOrg} />
                <ChevronsUpDown className="text-muted-foreground ml-auto" />
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="start"
                className="w-(--anchor-width) md:w-[min(20rem,calc(100vw-2rem))]"
                side={isMobile ? "bottom" : "right"}
              >
                <DropdownMenuGroup>
                  <DropdownMenuLabel className="font-medium tracking-normal normal-case">
                    Organizations
                  </DropdownMenuLabel>
                </DropdownMenuGroup>
                <div className="max-h-72 scroll-fade scrollbar-none overflow-y-auto">
                  {(error || queryError) && (
                    <DropdownMenuItem className="text-destructive cursor-not-allowed">
                      {error ||
                        queryError?.message ||
                        "Failed to load organizations"}
                    </DropdownMenuItem>
                  )}
                  {orgs.length === 0 && (isLoading || isPending) && (
                    <DropdownMenuItem className="cursor-not-allowed justify-center">
                      <Spinner className="size-8" />
                    </DropdownMenuItem>
                  )}
                  {orgs.length > 0 &&
                    orgs.map((org) => (
                      <DropdownMenuItem
                        className={cn(
                          "group normal-case",
                          org.slug === activeOrg?.slug &&
                            "bg-primary/5 ring-primary/20 ring-1 ring-inset data-highlighted:bg-primary/10! data-highlighted:ring-primary/30",
                        )}
                        key={org.slug}
                        onClick={() => void switchOrganization(org.slug)}
                      >
                        <OrgInfo
                          isActive={org.slug === activeOrg?.slug}
                          org={org}
                          showControls={true}
                        />
                      </DropdownMenuItem>
                    ))}
                </div>

                <DropdownMenuSeparator />
                <DropdownMenuItem
                  className="text-sm tracking-normal normal-case"
                  closeOnClick={false}
                  onClick={() => setOpenCreateOrg(true)}
                >
                  <span className="bg-primary/10 text-primary flex size-8 items-center justify-center rounded-lg">
                    <IconPlus className="size-4" />
                  </span>
                  Create organization
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            <CreateOrgModal
              onOpenChange={(next) => setOpenCreateOrg(next)}
              open={openCreateOrg}
              showTrigger={false}
            />
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  )
}
