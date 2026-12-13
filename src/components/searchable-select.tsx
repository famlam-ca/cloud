"use client"

import { Combobox as ComboboxPrimitive } from "@base-ui/react/combobox"
import { IconSearch, IconSelector } from "@tabler/icons-react"
import { cn } from "cn"
import * as React from "react"

import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox"
import { InputGroupAddon } from "@/components/ui/input-group"

export interface SearchableSelectItem<Value extends string = string> {
  disabled?: boolean
  keywords?: readonly string[]
  label: string
  value: Value
}

export interface SearchableSelectProps<
  Item extends SearchableSelectItem<Value>,
  Value extends string = Item["value"],
> {
  "aria-invalid"?: boolean
  "aria-label"?: string
  "aria-labelledby"?: string
  className?: string
  contentClassName?: string
  disabled?: boolean
  emptyMessage?: React.ReactNode
  id?: string
  items: readonly Item[]
  listClassName?: string
  /** Called when the list opens or closes; use `open === false` as "blur" for form libraries. */
  onOpenChange?: (open: boolean) => void
  onValueChange: (value: Value) => void
  placeholder?: React.ReactNode
  renderItem?: (item: Item) => React.ReactNode
  renderValue?: (item: Item) => React.ReactNode
  searchPlaceholder?: string
  size?: "default" | "sm"
  value: Value | null
}

function normalize(text: string) {
  return text.toLowerCase().replaceAll(/[\s_.:-]+/g, " ")
}

function matches(item: SearchableSelectItem, query: string) {
  const haystack = normalize([item.label, ...(item.keywords ?? [])].join(" "))
  return normalize(query)
    .split(" ")
    .every((token) => haystack.includes(token))
}

export function SearchableSelect<
  Item extends SearchableSelectItem<Value>,
  Value extends string = Item["value"],
>({
  "aria-invalid": ariaInvalid,
  "aria-label": ariaLabel,
  "aria-labelledby": ariaLabelledBy,
  className,
  contentClassName,
  disabled,
  emptyMessage = "No matches.",
  id,
  items,
  listClassName,
  onOpenChange,
  onValueChange,
  placeholder = "Select…",
  renderItem,
  renderValue,
  searchPlaceholder = "Search…",
  size = "default",
  value,
}: SearchableSelectProps<Item, Value>) {
  const collection = React.useMemo(
    () =>
      ComboboxPrimitive.createItems<SearchableSelectItem, string>(items, {
        getLabel: (item) => item.label,
        getValue: (item) => item.value,
      }),
    [items],
  )
  const selected = items.find((item) => item.value === value)

  return (
    <Combobox
      disabled={disabled}
      filter={(item: SearchableSelectItem, query: string) =>
        matches(item, query)
      }
      items={collection}
      onOpenChange={onOpenChange}
      onValueChange={(next) => {
        if (typeof next === "string" && next !== value) {
          onValueChange(next as Value)
        }
      }}
      value={value}
    >
      <ComboboxPrimitive.Trigger
        aria-invalid={ariaInvalid}
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        className={cn(
          "flex w-fit min-w-0 items-center justify-between gap-1.5 rounded-lg border border-input bg-transparent py-2 pr-2 pl-2.5 text-left text-sm whitespace-nowrap transition-colors outline-none select-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 data-placeholder:text-muted-foreground data-[size=default]:h-8 data-[size=sm]:h-7 data-[size=sm]:rounded-[min(var(--radius-md),10px)] dark:bg-input/30 dark:hover:bg-input/50 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
          className,
        )}
        data-size={size}
        data-slot="searchable-select-trigger"
        id={id}
      >
        <span className="flex min-w-0 flex-1 items-center gap-1.5 truncate">
          {selected ? (renderValue?.(selected) ?? selected.label) : placeholder}
        </span>
        <IconSelector className="pointer-events-none size-3.5 text-muted-foreground" />
      </ComboboxPrimitive.Trigger>
      <ComboboxContent
        className={cn(
          "min-w-[max(var(--anchor-width),12rem)]",
          contentClassName,
        )}
      >
        <ComboboxInput
          aria-label={searchPlaceholder}
          placeholder={searchPlaceholder}
          showTrigger={false}
        >
          <InputGroupAddon>
            <IconSearch />
          </InputGroupAddon>
        </ComboboxInput>
        <ComboboxEmpty>{emptyMessage}</ComboboxEmpty>
        <ComboboxList className={listClassName}>
          {(item: Item) => (
            <ComboboxItem
              disabled={item.disabled}
              key={item.value}
              value={item.value}
            >
              {renderItem?.(item) ?? item.label}
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  )
}
