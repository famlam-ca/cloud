"use client"

import { IconCalendar, IconX } from "@tabler/icons-react"
import { cn } from "cn"
import { format, formatDistance, set, startOfDay } from "date-fns"
import * as React from "react"

import { Button } from "@/components/ui/button"
import { Calendar } from "@/components/ui/calendar"
import { Input } from "@/components/ui/input"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group"
import { Label } from "@/components/ui/label"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import {
  clampToRange,
  formatDateTime,
  fromNativeInput,
  parseNaturalDate,
  rangeIssue,
  toNativeInput,
} from "@/helpers/natural-date"
import { useIsBreakpoint } from "@/hooks/use-media-query"
import { useNow } from "@/hooks/use-now"

export const EXPIRY_PRESETS = [
  "In 1 hour",
  "Tomorrow",
  "In 1 week",
  "In 1 month",
  "In 3 months",
  "In 1 year",
] as const

export const SCHEDULE_PRESETS = [
  "In 1 hour",
  "Tonight 10pm",
  "Tomorrow 9am",
  "Monday 9am",
  "In 1 week",
] as const

const DEFAULT_TIME = { hours: 9, minutes: 0 }

type DateTimePickerProps = {
  "aria-describedby"?: string
  className?: string
  disabled?: boolean
  id?: string
  max?: Date
  min?: Date
  onChange: (value: Date | null) => void
  onValidityChange?: (valid: boolean) => void
  placeholder?: string
  presets?: readonly string[]
  value: Date | null
}

export function DateTimePicker(props: DateTimePickerProps) {
  const isMobile = useIsBreakpoint("md")
  return isMobile ? (
    <NativeDateTimePicker {...props} />
  ) : (
    <NaturalDateTimePicker {...props} />
  )
}

function useReportValidity(
  valid: boolean,
  onValidityChange?: (valid: boolean) => void,
) {
  const report = React.useEffectEvent((next: boolean) =>
    onValidityChange?.(next),
  )
  React.useEffect(() => {
    report(valid)
  }, [valid])
  React.useEffect(() => () => report(true), [])
}

function joinIds(...ids: (string | undefined)[]) {
  return ids.filter(Boolean).join(" ") || undefined
}

function describeIssue(
  issue: "early" | "late" | "unreadable",
  text: string,
  { max, min }: { max?: Date; min?: Date },
) {
  if (issue === "unreadable") {
    return `Couldn't read "${text.trim()}". Try "tomorrow 9am" or "in 2 weeks".`
  }
  if (issue === "early" && min)
    return `Pick a time after ${formatDateTime(min)}.`
  if (issue === "late" && max)
    return `Pick a time before ${formatDateTime(max)}.`
  return null
}

function NaturalDateTimePicker({
  "aria-describedby": describedBy,
  className,
  disabled,
  id,
  max,
  min,
  onChange,
  onValidityChange,
  placeholder,
  presets = [],
  value,
}: DateTimePickerProps) {
  const hintId = React.useId()
  const timeId = React.useId()
  const [open, setOpen] = React.useState(false)
  const [text, setText] = React.useState(() => formatDateTime(value))

  // Follow outside changes (a reset, an edit dialog opening) without
  // clobbering what the user is typing: dates we emitted are already synced.
  const [synced, setSynced] = React.useState(value)
  if (synced?.getTime() !== value?.getTime()) {
    setSynced(value)
    setText(formatDateTime(value))
  }

  const now = useNow()
  const range = { max, min }
  const draft = parseNaturalDate(text, now)
  const issue = text.trim()
    ? draft
      ? rangeIssue(draft, range)
      : "unreadable"
    : null
  useReportValidity(issue === null, onValidityChange)

  function emit(next: Date | null) {
    setSynced(next)
    onChange(next)
  }

  function applyText(next: string) {
    setText(next)
    if (!next.trim()) {
      emit(null)
      return
    }
    const parsed = parseNaturalDate(next)
    if (parsed && rangeIssue(parsed, range) === null) emit(parsed)
  }

  function pick(date: Date) {
    applyText(formatDateTime(date))
  }

  function commit() {
    // Normalise what was typed ("1 week") to the date it was read as.
    if (value && draft && !issue) setText(formatDateTime(value))
  }

  const selectedTime = value
    ? { hours: value.getHours(), minutes: value.getMinutes() }
    : DEFAULT_TIME

  const disabledDays = [
    ...(min ? [{ before: startOfDay(min) }] : []),
    ...(max ? [{ after: max }] : []),
  ]

  let hint: string | null = null
  if (issue) hint = describeIssue(issue, text, range)
  else if (draft && text !== formatDateTime(draft)) {
    hint = `${format(draft, "EEE, PPp")} (${formatDistance(draft, now, { addSuffix: true })})`
  } else if (value) {
    hint = formatDistance(value, now, { addSuffix: true })
  }

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <InputGroup data-disabled={disabled || undefined}>
        <InputGroupInput
          aria-describedby={joinIds(describedBy, hint ? hintId : undefined)}
          aria-invalid={issue ? true : undefined}
          autoComplete="off"
          disabled={disabled}
          id={id}
          onBlur={commit}
          onChange={(e) => applyText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault()
              setOpen(true)
            } else if (e.key === "Enter") {
              if (issue) e.preventDefault()
              else commit()
            }
          }}
          placeholder={placeholder}
          value={text}
        />
        <InputGroupAddon align="inline-end">
          {text ? (
            <InputGroupButton
              aria-label="Clear"
              disabled={disabled}
              onClick={() => applyText("")}
              size="icon-xs"
            >
              <IconX />
            </InputGroupButton>
          ) : null}
          <Popover onOpenChange={setOpen} open={open}>
            <PopoverTrigger
              disabled={disabled}
              render={
                <InputGroupButton aria-label="Pick a date" size="icon-xs" />
              }
            >
              <IconCalendar />
            </PopoverTrigger>
            <PopoverContent
              align="end"
              className="w-auto flex-row gap-0 overflow-hidden p-0"
              sideOffset={8}
            >
              {presets.length > 0 ? (
                <div className="flex flex-col gap-0.5 border-r p-2">
                  {presets.map((preset) => {
                    const date = parseNaturalDate(preset, now)
                    return (
                      <Button
                        className="justify-start"
                        disabled={!date || rangeIssue(date, range) !== null}
                        key={preset}
                        onClick={() => {
                          const fresh = parseNaturalDate(preset)
                          if (!fresh) return
                          pick(fresh)
                          setOpen(false)
                        }}
                        size="sm"
                        variant="ghost"
                      >
                        {preset}
                      </Button>
                    )
                  })}
                </div>
              ) : null}
              <div className="flex flex-col">
                <Calendar
                  captionLayout="dropdown"
                  defaultMonth={value ?? draft ?? min ?? now}
                  disabled={disabledDays}
                  endMonth={max ?? new Date(now.getFullYear() + 5, 11)}
                  mode="single"
                  onSelect={(day) => {
                    if (!day) return
                    pick(clampToRange(set(day, selectedTime), range))
                  }}
                  selected={value ?? undefined}
                  startMonth={min ?? new Date(now.getFullYear() - 5, 0)}
                />
                <div className="flex items-center justify-between gap-3 border-t p-3">
                  <Label htmlFor={timeId}>Time</Label>
                  <Input
                    className="w-32 appearance-none [&::-webkit-calendar-picker-indicator]:hidden"
                    id={timeId}
                    onChange={(e) => {
                      const [hours, minutes] = e.target.value
                        .split(":")
                        .map(Number)
                      if (hours === undefined || minutes === undefined) return
                      pick(
                        set(value ?? now, {
                          hours,
                          milliseconds: 0,
                          minutes,
                          seconds: 0,
                        }),
                      )
                    }}
                    type="time"
                    value={format(set(now, selectedTime), "HH:mm")}
                  />
                </div>
              </div>
            </PopoverContent>
          </Popover>
        </InputGroupAddon>
      </InputGroup>
      {hint ? (
        <p
          aria-live="polite"
          className={cn(
            "px-1 text-xs",
            issue ? "text-destructive" : "text-muted-foreground",
          )}
          id={hintId}
        >
          {hint}
        </p>
      ) : null}
    </div>
  )
}

function NativeDateTimePicker({
  "aria-describedby": describedBy,
  className,
  disabled,
  id,
  max,
  min,
  onChange,
  onValidityChange,
  placeholder,
  value,
}: DateTimePickerProps) {
  const hintId = React.useId()
  const range = { max, min }
  const issue = value ? rangeIssue(value, range) : null
  const hint = issue ? describeIssue(issue, "", range) : null
  useReportValidity(issue === null, onValidityChange)

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <div className="flex items-center gap-2">
        <Input
          aria-describedby={joinIds(describedBy, hint ? hintId : undefined)}
          aria-invalid={issue ? true : undefined}
          className="min-w-0 flex-1"
          disabled={disabled}
          id={id}
          max={toNativeInput(max) || undefined}
          min={toNativeInput(min) || undefined}
          onChange={(e) => onChange(fromNativeInput(e.target.value))}
          placeholder={placeholder}
          type="datetime-local"
          value={toNativeInput(value)}
        />
        {value ? (
          <Button
            aria-label="Clear"
            disabled={disabled}
            onClick={() => onChange(null)}
            size="icon"
            type="button"
            variant="ghost"
          >
            <IconX />
          </Button>
        ) : null}
      </div>
      {hint ? (
        <p
          aria-live="polite"
          className="px-1 text-xs text-destructive"
          id={hintId}
        >
          {hint}
        </p>
      ) : null}
    </div>
  )
}
