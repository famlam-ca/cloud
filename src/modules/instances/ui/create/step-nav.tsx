"use client"

import { IconCheck } from "@tabler/icons-react"
import { cn } from "cn"

import { CREATE_INSTANCE_STEPS } from "./steps"

export function StepNav({
  canVisit,
  current,
  isComplete,
  onSelect,
}: {
  canVisit: (index: number) => boolean
  current: number
  isComplete: (index: number) => boolean
  onSelect: (index: number) => void
}) {
  return (
    <nav aria-label="Create instance steps">
      <ol className="flex items-center gap-2 sm:gap-3">
        {CREATE_INSTANCE_STEPS.map((step, index) => {
          const isCurrent = index === current
          const complete = !isCurrent && isComplete(index)
          const reachable = !isCurrent && canVisit(index)
          const isLast = index === CREATE_INSTANCE_STEPS.length - 1

          return (
            <li
              className={cn(
                "flex items-center gap-2 sm:gap-3",
                !isLast && "flex-1",
              )}
              key={step.id}
            >
              <button
                aria-current={isCurrent ? "step" : undefined}
                className={cn(
                  "group/step flex shrink-0 items-center gap-3 rounded-lg p-1 text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
                  reachable ? "cursor-pointer" : "cursor-default",
                )}
                disabled={!reachable}
                onClick={() => onSelect(index)}
                type="button"
              >
                <span
                  className={cn(
                    "flex size-9 shrink-0 items-center justify-center rounded-full border text-sm font-semibold tabular-nums transition-colors",
                    isCurrent &&
                      "border-primary bg-primary/10 text-primary ring-4 ring-primary/10",
                    complete &&
                      "border-primary bg-primary text-primary-foreground group-hover/step:bg-primary/85",
                    !isCurrent &&
                      !complete &&
                      "border-border bg-card text-muted-foreground",
                  )}
                >
                  {complete ? <IconCheck className="size-4" /> : index + 1}
                </span>
                <span
                  className={cn(
                    "flex flex-col leading-tight",
                    // On phones only the current step keeps its label.
                    !isCurrent && "max-md:sr-only",
                  )}
                >
                  <span
                    className={cn(
                      "truncate text-sm font-medium",
                      !isCurrent && !complete && "text-muted-foreground",
                    )}
                  >
                    {step.title}
                  </span>
                  <span className="truncate text-xs text-muted-foreground max-lg:hidden">
                    {step.description}
                  </span>
                </span>
              </button>
              {!isLast && (
                <span
                  aria-hidden
                  className={cn(
                    "h-px min-w-4 flex-1 rounded-full transition-colors",
                    complete ? "bg-primary/60" : "bg-border",
                  )}
                />
              )}
            </li>
          )
        })}
      </ol>
    </nav>
  )
}
