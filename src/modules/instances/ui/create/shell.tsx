import { IconArrowLeft } from "@tabler/icons-react"
import type { Route } from "next"
import Link from "next/link"

import { PageHeader } from "@/components/page-header"
import {
  CardAction,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"

import { CREATE_INSTANCE_STEPS } from "./steps"

/**
 * Layout shared by the form and its loading skeleton, so the skeleton has
 * exactly the shape of the page it stands in for.
 */
export const CREATE_INSTANCE_GRID =
  "grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] xl:grid-cols-[minmax(0,1fr)_24rem]"

/** The summary column: hidden on phones, sticky beside the step card. */
export const CREATE_INSTANCE_SUMMARY_COLUMN =
  "max-lg:hidden lg:sticky lg:top-[calc(var(--header-height)+0.5rem)]"

export function CreateInstanceHeader({
  instancesPath,
}: {
  instancesPath: Route
}) {
  return (
    <PageHeader
      description="Pick a name, an operating system and a size. You can change most things later."
      eyebrow={
        <Link
          className="inline-flex items-center gap-1 transition-colors hover:text-primary/80"
          href={instancesPath}
        >
          <IconArrowLeft className="size-4" /> Instances
        </Link>
      }
      title="New instance"
    />
  )
}

export function StepCardHeader({ index }: { index: number }) {
  const step = CREATE_INSTANCE_STEPS[index]

  return (
    <CardHeader>
      <CardTitle>{step.title}</CardTitle>
      <CardDescription>{step.lead}</CardDescription>
      <CardAction className="text-xs text-muted-foreground tabular-nums">
        {index + 1} / {CREATE_INSTANCE_STEPS.length}
      </CardAction>
    </CardHeader>
  )
}
