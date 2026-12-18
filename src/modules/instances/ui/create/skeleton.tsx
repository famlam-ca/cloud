"use client"

import { IconArrowRight } from "@tabler/icons-react"
import Link from "next/link"
import { useParams } from "next/navigation"

import { PageBody } from "@/components/page-header"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardFooter } from "@/components/ui/card"
import { organizationPath } from "@/lib/organization-path"

import { BasicsStepSkeleton } from "./basics-step"
import {
  CREATE_INSTANCE_GRID,
  CREATE_INSTANCE_SUMMARY_COLUMN,
  CreateInstanceHeader,
  StepCardHeader,
} from "./shell"
import { StepNav } from "./step-nav"
import { CreateInstanceSummaryCard } from "./summary"

function noSteps() {
  return false
}

function ignoreStep() {}

/**
 * The create page while it loads. Everything that doesn't need data is real
 * (header, steps, step card, summary with nothing chosen yet); only the parts
 * of the first step that do are placeholders.
 */
export function CreateInstanceSkeleton() {
  const { slug } = useParams<{ slug: string }>()
  const instancesPath = organizationPath(slug, "instances")

  return (
    <PageBody>
      <CreateInstanceHeader instancesPath={instancesPath} />

      <StepNav
        canVisit={noSteps}
        current={0}
        isComplete={noSteps}
        onSelect={ignoreStep}
      />

      <div className={CREATE_INSTANCE_GRID}>
        <Card size="sm">
          <StepCardHeader index={0} />
          <CardContent className="@container">
            <BasicsStepSkeleton />
          </CardContent>
          <CardFooter className="gap-2 py-3">
            <Button
              nativeButton={false}
              render={<Link href={instancesPath} />}
              variant="ghost"
            >
              Cancel
            </Button>
            <Button className="ml-auto" disabled type="button">
              Continue <IconArrowRight />
            </Button>
          </CardFooter>
        </Card>

        <div className={CREATE_INSTANCE_SUMMARY_COLUMN}>
          <CreateInstanceSummaryCard selection={{}} values={{}} />
        </div>
      </div>
    </PageBody>
  )
}
