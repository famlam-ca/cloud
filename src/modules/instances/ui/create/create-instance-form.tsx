"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import {
  IconAlertTriangle,
  IconArrowLeft,
  IconArrowRight,
  IconRocket,
} from "@tabler/icons-react"
import { cn } from "cn"
import Link from "next/link"
import { useRouter } from "next/navigation"
import * as React from "react"
import { type FieldErrors, useForm, useWatch } from "react-hook-form"

import { PageBody } from "@/components/page-header"
import { QueryBoundary } from "@/components/query-error"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardFooter } from "@/components/ui/card"
import { Spinner } from "@/components/ui/spinner"
import { api } from "@/lib/api/client"
import { organizationPath } from "@/lib/organization-path"
import { refinedCreateInstanceSchema } from "@/modules/instances/schemas/instance"

import { BasicsStep } from "./basics-step"
import { ImageStep, ImageStepSkeleton } from "./image-step"
import { PlanStep, PlanStepSkeleton } from "./plan-step"
import { ReviewStep, ReviewStepSkeleton } from "./review-step"
import {
  CREATE_INSTANCE_GRID,
  CREATE_INSTANCE_SUMMARY_COLUMN,
  CreateInstanceHeader,
  StepCardHeader,
} from "./shell"
import { StepNav } from "./step-nav"
import {
  CREATE_INSTANCE_STEPS,
  type CreateInstanceValues,
  LAST_STEP,
  isStepFilled,
  stepOfField,
} from "./steps"
import { CreateInstanceSummary, CreateInstanceSummaryCard } from "./summary"
import {
  type InstanceSelection,
  chosenValues,
  resolveSelection,
  unavailableFields,
  useLoadedInstanceSelection,
} from "./use-selection"

/**
 * Ignore a submit this soon after reaching the review step: "Create instance"
 * renders where "Continue" was, so a double-click must not launch anything.
 */
const REVIEW_SUBMIT_GRACE_MS = 600

/** Server errors the user can fix by trying again or by changing nothing. */
const PLAIN_ERROR_CODES = new Set(["FORBIDDEN", "PRECONDITION_FAILED"])

function CreateErrorAlert({
  code,
  message,
}: {
  code: string | undefined
  message: string
}) {
  // Limits, disabled creation and missing permissions already explain
  // themselves; anything else failed on our side or on the way to us.
  const plain = code !== undefined && PLAIN_ERROR_CODES.has(code)
  const explanation = plain
    ? message
    : code
      ? "Something failed on our side, not in anything you chose. Your choices are kept, so you can try again."
      : "We couldn't reach the server. Check your connection; your choices are kept, so you can try again."

  return (
    <Alert className="mt-6" variant="destructive">
      <IconAlertTriangle />
      <AlertTitle>The instance was not created</AlertTitle>
      <AlertDescription>
        <p>{explanation}</p>
        {!plain && <p className="font-mono text-xs wrap-anywhere">{message}</p>}
      </AlertDescription>
    </Alert>
  )
}

/** Both labels share one grid cell, so the button keeps its width. */
function CreateButtonLabel({ pending }: { pending: boolean }) {
  return (
    <span className="grid *:col-start-1 *:row-start-1">
      <span
        className={cn(
          "inline-flex items-center justify-center gap-1.5",
          pending && "invisible",
        )}
      >
        <IconRocket /> Create instance
      </span>
      <span
        className={cn(
          "inline-flex items-center justify-center gap-1.5",
          !pending && "invisible",
        )}
      >
        {pending && <Spinner />} Creating…
      </span>
    </span>
  )
}

export function CreateInstanceForm({ slug }: { slug: string }) {
  const router = useRouter()
  const utils = api.useUtils()
  const cardRef = React.useRef<HTMLDivElement>(null)
  const reviewReachedAt = React.useRef(0)

  const [current, setCurrent] = React.useState(0)
  const [furthest, setFurthest] = React.useState(0)

  const form = useForm<CreateInstanceValues>({
    defaultValues: {
      hostname: "",
      operatingSystemId: "",
      resourcePlanId: "",
      sshKeyId: "",
    },
    mode: "onTouched",
    resolver: zodResolver(refinedCreateInstanceSchema),
  })
  const values = useWatch({ control: form.control })

  // A pick that was retired or deleted since (or whose list failed to load)
  // doesn't count, so its step can't be skipped past.
  const selection = useLoadedInstanceSelection(values)
  const chosen = chosenValues(values, selection)

  const create = api.instance.create.useMutation({
    async onError(error) {
      const code = error.data?.code
      // A plan, image or key that went away since it was picked: reload the
      // catalog and send the user back to that choice.
      if (code === "BAD_REQUEST" || code === "NOT_FOUND") {
        await Promise.all([
          utils.sshKey.list.invalidate(),
          utils.operatingSystem.list.invalidate(),
          utils.resourcePlan.list.invalidate(),
        ])
        const fresh = resolveSelection(form.getValues(), {
          operatingSystems: utils.operatingSystem.list.getData(),
          resourcePlans: utils.resourcePlan.list.getData(),
          sshKeys: utils.sshKey.list.getData(),
        })
        if (sendBackToUnavailable(fresh)) return
      }
      form.setError("root.server", { message: error.message, type: code })
    },
    async onSuccess(data) {
      await utils.instance.list.invalidate()
      router.push(organizationPath(slug, `instances/${data.instanceId}`))
    },
  })

  const step = CREATE_INSTANCE_STEPS[current]
  const isLast = current === LAST_STEP
  const isBusy = create.isPending || create.isSuccess
  const serverError = form.formState.errors.root?.server

  /** A step can be opened once reached and every step before it is filled. */
  function canVisit(index: number) {
    return (
      index <= furthest &&
      CREATE_INSTANCE_STEPS.slice(0, index).every((_, i) =>
        isStepFilled(i, chosen),
      )
    )
  }

  function isComplete(index: number) {
    return index < LAST_STEP && index < furthest && isStepFilled(index, chosen)
  }

  function goTo(index: number) {
    setCurrent(index)
    setFurthest((prev) => Math.max(prev, index))
    if (index === LAST_STEP) reviewReachedAt.current = Date.now()

    // Long steps (images) leave the user at the bottom on phones.
    const card = cardRef.current
    if (card && card.getBoundingClientRect().top < 0) {
      card.scrollIntoView({ behavior: "smooth", block: "start" })
    }
  }

  /**
   * Flags every pick that no longer resolves and opens the first step that
   * owns one. Returns whether there was any.
   */
  function sendBackToUnavailable(resolved: InstanceSelection) {
    const missing = unavailableFields(form.getValues(), resolved)
    for (const { field, unavailable } of missing) {
      form.setError(field, { message: unavailable })
    }
    if (missing.length > 0) {
      goTo(Math.min(...missing.map(({ field }) => stepOfField(field))))
    }
    return missing.length > 0
  }

  async function goNext() {
    const valid = await form.trigger([...step.fields])
    if (valid && isStepFilled(current, chosen)) goTo(current + 1)
  }

  function onValid(data: CreateInstanceValues) {
    if (isBusy) return
    if (Date.now() - reviewReachedAt.current < REVIEW_SUBMIT_GRACE_MS) return
    if (sendBackToUnavailable(selection)) return
    create.mutate(data)
  }

  function onInvalid(errors: FieldErrors<CreateInstanceValues>) {
    const steps = Object.keys(errors)
      .map(stepOfField)
      .filter((index) => index >= 0)
    if (steps.length > 0) goTo(Math.min(...steps))
  }

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    if (!isLast) {
      // Enter in a field moves on instead of submitting.
      event.preventDefault()
      void goNext()
      return
    }
    void form.handleSubmit(onValid, onInvalid)(event)
  }

  const instancesPath = organizationPath(slug, "instances")

  return (
    <PageBody>
      <CreateInstanceHeader instancesPath={instancesPath} />

      <StepNav
        canVisit={canVisit}
        current={current}
        isComplete={isComplete}
        onSelect={goTo}
      />

      <form className={CREATE_INSTANCE_GRID} noValidate onSubmit={onSubmit}>
        <Card className="scroll-mt-24" ref={cardRef} size="sm">
          <StepCardHeader index={current} />
          <CardContent
            className="@container animate-in duration-200 fade-in-0 slide-in-from-bottom-1"
            key={step.id}
          >
            {step.id === "basics" && (
              <BasicsStep control={form.control} slug={slug} />
            )}
            {step.id === "image" && (
              <QueryBoundary
                className="bg-muted/40"
                fallback={<ImageStepSkeleton />}
                title="Couldn't load the operating systems"
              >
                <ImageStep control={form.control} />
              </QueryBoundary>
            )}
            {step.id === "plan" && (
              <QueryBoundary
                className="bg-muted/40"
                fallback={<PlanStepSkeleton />}
                title="Couldn't load the plans"
              >
                <PlanStep control={form.control} />
              </QueryBoundary>
            )}
            {step.id === "review" && (
              <QueryBoundary
                className="bg-muted/40"
                fallback={<ReviewStepSkeleton />}
                title="Couldn't load your choices"
              >
                <ReviewStep onEdit={goTo} values={values} />
              </QueryBoundary>
            )}
            {isLast && serverError?.message && (
              <CreateErrorAlert
                code={
                  typeof serverError.type === "string"
                    ? serverError.type
                    : undefined
                }
                message={serverError.message}
              />
            )}
          </CardContent>
          <CardFooter className="gap-2 py-3">
            {current === 0 ? (
              <Button
                nativeButton={false}
                render={<Link href={instancesPath} />}
                variant="ghost"
              >
                Cancel
              </Button>
            ) : (
              <Button
                disabled={isBusy}
                onClick={() => goTo(current - 1)}
                type="button"
                variant="ghost"
              >
                <IconArrowLeft /> Back
              </Button>
            )}
            {isLast ? (
              <Button
                className="ml-auto"
                disabled={isBusy}
                key="create"
                type="submit"
              >
                <CreateButtonLabel pending={isBusy} />
              </Button>
            ) : (
              <Button
                className="ml-auto"
                disabled={!isStepFilled(current, chosen)}
                key="next"
                type="submit"
              >
                Continue <IconArrowRight />
              </Button>
            )}
          </CardFooter>
        </Card>

        <div className={CREATE_INSTANCE_SUMMARY_COLUMN}>
          <QueryBoundary
            fallback={
              <CreateInstanceSummaryCard
                loading
                selection={selection}
                values={values}
              />
            }
            title="Couldn't load the summary"
          >
            <CreateInstanceSummary values={values} />
          </QueryBoundary>
        </div>
      </form>
    </PageBody>
  )
}
