"use client"

import { IconChevronDown, IconCloudDownload } from "@tabler/icons-react"
import Link from "next/link"
import * as React from "react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemTitle,
} from "@/components/ui/item"
import {
  ResponsiveDialogBody,
  ResponsiveDialogDescription,
  ResponsiveDialogFooter,
  ResponsiveDialogHeader,
  ResponsiveDialogTitle,
} from "@/components/ui/responsive-dialog"
import { plural } from "@/helpers/plural"

import type { StarterSeedResult } from "../../schemas/starter"
import { STARTER_TEMPLATES } from "../../schemas/starter"
import { TemplateBuildDialog } from "../catalog/template-build-dialog"
import { TemplateCommandBlock } from "./template-command-block"

const PROXMOX_NOTE = {
  missing: "Not in Proxmox yet",
  template: "Template found in Proxmox",
  unknown: "Proxmox couldn't be checked",
  vm: "VMID is not a template",
} as const

function isBuildable(template: StarterSeedResult["templates"][number]) {
  return template.proxmox === "missing" || template.proxmox === "unknown"
}

export function StarterResult({
  node,
  onClose,
  pool,
  result,
  vlanId,
}: {
  node: string
  onClose: () => void
  pool: string
  result: StarterSeedResult
  vlanId: number
}) {
  const [building, setBuilding] = React.useState<string | null>(null)
  const [started, setStarted] = React.useState<ReadonlySet<string>>(new Set())
  const inactive = result.templates.filter((t) => t.status === "inactive")
  const toCreate = inactive.flatMap((t) => {
    const starter = STARTER_TEMPLATES.find((s) => s.slug === t.slug)
    return starter && t.created ? [{ ...starter, pveVmid: t.pveVmid }] : []
  })

  return (
    <>
      <ResponsiveDialogHeader>
        <ResponsiveDialogTitle>Platform set up</ResponsiveDialogTitle>
        <ResponsiveDialogDescription>
          {inactive.length > 0
            ? "Members can create instances once a template is active."
            : "Members can create instances now."}
        </ResponsiveDialogDescription>
      </ResponsiveDialogHeader>
      <ResponsiveDialogBody className="flex flex-col gap-6">
        <ItemGroup className="gap-2">
          {result.templates.map((template) => (
            <Item key={template.slug} size="sm" variant="outline">
              <ItemContent>
                <ItemTitle>{template.name}</ItemTitle>
                <ItemDescription>
                  {template.created
                    ? `VMID ${template.pveVmid} · ${PROXMOX_NOTE[template.proxmox]}`
                    : "Already existed, left unchanged"}
                </ItemDescription>
              </ItemContent>
              {template.created ? (
                <ItemActions>
                  {template.id && started.has(template.id) ? (
                    <Badge variant="secondary">Building</Badge>
                  ) : template.id && isBuildable(template) ? (
                    <Button
                      onClick={() => setBuilding(template.id)}
                      size="sm"
                      type="button"
                      variant="outline"
                    >
                      <IconCloudDownload />
                      Build
                    </Button>
                  ) : (
                    <Badge
                      variant={
                        template.status === "active" ? "success" : "warning"
                      }
                    >
                      {template.status === "active" ? "Active" : "Inactive"}
                    </Badge>
                  )}
                </ItemActions>
              ) : null}
            </Item>
          ))}
          <Item size="sm" variant="outline">
            <ItemContent>
              <ItemTitle>Resource plans</ItemTitle>
              <ItemDescription>
                {result.plans.created === result.plans.total
                  ? `${plural(result.plans.created, "plan")} added`
                  : `${result.plans.created} of ${result.plans.total} added, the rest already existed`}
              </ItemDescription>
            </ItemContent>
          </Item>
          <Item size="sm" variant="outline">
            <ItemContent>
              <ItemTitle>Cloud network</ItemTitle>
              <ItemDescription>
                {result.network.created ? "Added" : "Already set up"}
              </ItemDescription>
            </ItemContent>
          </Item>
        </ItemGroup>

        {toCreate.length > 0 ? (
          <div className="flex flex-col gap-2">
            <h3 className="text-sm font-medium">
              Create the inactive{" "}
              {toCreate.length === 1 ? "template" : "templates"} in Proxmox
            </h3>
            <p className="text-sm text-muted-foreground">
              Build lets Proxmox download the cloud image and turn it into a
              template; it is activated when done. You can also do this later
              under Templates.
            </p>
            <Collapsible className="flex flex-col gap-2">
              <CollapsibleTrigger
                render={
                  <Button
                    className="group/trigger w-fit px-0"
                    size="sm"
                    type="button"
                    variant="link"
                  />
                }
              >
                Or run the commands yourself
                <IconChevronDown className="transition-transform group-data-panel-open/trigger:rotate-180" />
              </CollapsibleTrigger>
              <CollapsibleContent className="flex flex-col gap-2">
                <p className="text-sm text-muted-foreground">
                  Run this as root on node{" "}
                  <span className="font-mono">{node}</span>, then set{" "}
                  {toCreate.length === 1 ? "it" : "each one"} to Active under
                  Templates.
                </p>
                <TemplateCommandBlock
                  node={node}
                  pool={pool}
                  templates={toCreate}
                  vlanId={vlanId}
                />
              </CollapsibleContent>
            </Collapsible>
          </div>
        ) : null}
        <TemplateBuildDialog
          onOpenChange={(open) => {
            if (open || !building) return
            setBuilding(null)
          }}
          onStarted={(id) => setStarted((prev) => new Set(prev).add(id))}
          open={!!building}
          templateId={building}
        />
      </ResponsiveDialogBody>
      <ResponsiveDialogFooter>
        {inactive.length > 0 ? (
          <>
            <Button onClick={onClose} type="button" variant="ghost">
              Close
            </Button>
            <Button
              nativeButton={false}
              render={<Link href="/admin/templates" onClick={onClose} />}
            >
              Go to templates
            </Button>
          </>
        ) : (
          <Button onClick={onClose} type="button">
            Done
          </Button>
        )}
      </ResponsiveDialogFooter>
    </>
  )
}
