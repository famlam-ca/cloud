"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { IconArrowLeft, IconArrowRight, IconRocket } from "@tabler/icons-react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import * as React from "react"
import { type FieldErrors, useForm, useWatch } from "react-hook-form"
import { toast } from "sonner"

import { PageBody, PageHeader } from "@/components/page-header"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Spinner } from "@/components/ui/spinner"
import { api } from "@/lib/api/client"
import { organizationPath } from "@/lib/organization-path"
import { refinedCreateInstanceSchema } from "@/modules/instances/schemas/instance"

import { BasicsStep } from "./basics-step"
import { ImageStep } from "./image-step"
import { PlanStep } from "./plan-step"
import { ReviewStep } from "./review-step"
import { StepNav } from "./step-nav"
import {
  CREATE_INSTANCE_STEPS,
  type CreateInstanceValues,
  LAST_STEP,
  isStepFilled,
  stepOfField,
} from "./steps"
import { CreateInstanceSummary } from "./summary"

/**
 * Ignore a submit this soon after reaching the review step: "Create instance"
 * renders where "Continue" was, so a double-click must not launch anything.
 */
const REVIEW_SUBMIT_GRACE_MS = 600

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

  const create = api.instance.create.useMutation({
    onError(error) {
      toast.error("Couldn't create the instance", {
        description: error.message,
      })
    },
    async onSuccess(data) {
      toast.success(`${form.getValues("hostname")} is on its way`, {
        description: "Provisioning has started.",
      })
      await utils.instance.list.invalidate()
      router.push(organizationPath(slug, `instances/${data.instanceId}`))
    },
  })

  const step = CREATE_INSTANCE_STEPS[current]
  const isLast = current === LAST_STEP
  const isBusy = create.isPending || create.isSuccess

  /** A step can be opened once reached and every step before it is filled. */
  const canVisit = (index: number) =>
    index <= furthest &&
    CREATE_INSTANCE_STEPS.slice(0, index).every((_, i) =>
      isStepFilled(i, values),
    )
  const isComplete = (index: number) =>
    index < LAST_STEP && index < furthest && isStepFilled(index, values)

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

  async function goNext() {
    const valid = await form.trigger([...step.fields])
    if (valid && isStepFilled(current, values)) goTo(current + 1)
  }

  function onValid(data: CreateInstanceValues) {
    if (isBusy) return
    if (Date.now() - reviewReachedAt.current < REVIEW_SUBMIT_GRACE_MS) return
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
      <PageHeader
        description="Pick a name, an operating system and a size. You can change most things later."
        eyebrow={
          <Link
            className="hover:text-primary/80 inline-flex items-center gap-1 transition-colors"
            href={instancesPath}
          >
            <IconArrowLeft className="size-4" /> Instances
          </Link>
        }
        title="New instance"
      />

      <StepNav
        canVisit={canVisit}
        current={current}
        isComplete={isComplete}
        onSelect={goTo}
      />

      <form
        className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] xl:grid-cols-[minmax(0,1fr)_24rem]"
        noValidate
        onSubmit={onSubmit}
      >
        <Card className="scroll-mt-24" ref={cardRef} size="sm">
          <CardHeader>
            <CardTitle>{step.title}</CardTitle>
            <CardDescription>{step.lead}</CardDescription>
            <CardAction className="text-muted-foreground text-xs tabular-nums">
              {current + 1} / {CREATE_INSTANCE_STEPS.length}
            </CardAction>
          </CardHeader>
          <CardContent
            className="animate-in fade-in-0 slide-in-from-bottom-1 @container duration-200"
            key={step.id}
          >
            {step.id === "basics" && (
              <BasicsStep control={form.control} slug={slug} />
            )}
            {step.id === "image" && <ImageStep control={form.control} />}
            {step.id === "plan" && <PlanStep control={form.control} />}
            {step.id === "review" && (
              <ReviewStep onEdit={goTo} values={values} />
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
                {isBusy ? <Spinner /> : <IconRocket />}
                Create instance
              </Button>
            ) : (
              <Button
                className="ml-auto"
                disabled={!isStepFilled(current, values)}
                key="next"
                type="submit"
              >
                Continue <IconArrowRight />
              </Button>
            )}
          </CardFooter>
        </Card>

        <CreateInstanceSummary
          className="max-lg:hidden lg:sticky lg:top-[calc(var(--header-height)+0.5rem)]"
          values={values}
        />
      </form>
    </PageBody>
  )
}
