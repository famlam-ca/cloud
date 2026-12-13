"use client"

import {
  IconDeviceLaptop,
  IconMoon,
  IconStarFilled,
  IconSun,
} from "@tabler/icons-react"
import { cn } from "cn"
import { useTheme } from "next-themes"

import { SearchableSelect } from "@/components/searchable-select"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { FieldError } from "@/components/ui/field"
import { Spinner } from "@/components/ui/spinner"
import { useHydrated } from "@/hooks/use-hydrated"
import { api } from "@/lib/api/client"

import { SettingRow } from "./setting-row"

const THEMES = [
  { icon: IconSun, label: "Light", value: "light" },
  { icon: IconMoon, label: "Dark", value: "dark" },
  { icon: IconDeviceLaptop, label: "System", value: "system" },
] as const

function DefaultOrganizationSetting() {
  const utils = api.useUtils()
  const [{ memberships }] = api.account.me.useSuspenseQuery()
  const current = memberships.find((m) => m.isDefault)
  const items = memberships.map((org) => ({
    keywords: [org.slug],
    label: org.name,
    value: org.id,
  }))

  const setDefault = api.organization.setDefault.useMutation({
    async onSuccess() {
      await Promise.all([
        utils.account.me.invalidate(),
        utils.organization.getDefault.invalidate(),
      ])
    },
  })

  // Show the pick right away; it falls back to the saved default on failure.
  const selectedId = setDefault.isPending
    ? setDefault.variables.organizationId
    : (current?.id ?? null)

  return (
    <SettingRow
      description="The organization you land in after signing in."
      htmlFor="default-organization"
      label="Default organization"
    >
      <div className="flex flex-col gap-1.5">
        <SearchableSelect
          aria-invalid={setDefault.isError}
          className="w-full sm:w-64"
          disabled={setDefault.isPending || memberships.length === 0}
          emptyMessage="No matching organizations."
          id="default-organization"
          items={items}
          onValueChange={(value) => {
            if (value !== current?.id) {
              setDefault.mutate({ organizationId: value })
            }
          }}
          placeholder="None"
          renderValue={(item) => (
            <>
              {setDefault.isPending ? (
                <Spinner className="size-3.5" />
              ) : (
                <IconStarFilled className="size-3.5 shrink-0 text-yellow-500 dark:text-yellow-400" />
              )}
              <span className="truncate">{item.label}</span>
            </>
          )}
          searchPlaceholder="Search organizations…"
          value={selectedId}
        />
        {setDefault.error && (
          <FieldError className="sm:w-64">
            {setDefault.error.message}
          </FieldError>
        )}
      </div>
    </SettingRow>
  )
}

function ThemeSetting() {
  const { setTheme, theme } = useTheme()
  // The stored theme is only known in the browser.
  const isHydrated = useHydrated()

  return (
    <SettingRow
      description="Saved in this browser. System follows your device."
      label="Theme"
    >
      <fieldset
        aria-label="Theme"
        className="m-0 grid grid-cols-3 gap-1 rounded-xl border-0 bg-muted/80 p-1 ring-1 ring-foreground/5"
      >
        {THEMES.map(({ icon: Icon, label, value }) => {
          const active = isHydrated && theme === value
          return (
            <button
              aria-pressed={active}
              className={cn(
                "inline-flex h-8 items-center justify-center gap-2 rounded-lg px-3 text-sm font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50",
                active && "bg-card text-foreground shadow-sm",
              )}
              key={value}
              onClick={() => setTheme(value)}
              type="button"
            >
              <Icon className={cn("size-4", active && "text-primary")} />
              {label}
            </button>
          )
        })}
      </fieldset>
    </SettingRow>
  )
}

export function AccountSettings() {
  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <Card size="sm">
        <CardHeader>
          <CardTitle>Organizations</CardTitle>
          <CardDescription>
            How the console picks an organization.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <DefaultOrganizationSetting />
        </CardContent>
      </Card>
      <Card size="sm">
        <CardHeader>
          <CardTitle>Appearance</CardTitle>
          <CardDescription>How the console looks to you.</CardDescription>
        </CardHeader>
        <CardContent>
          <ThemeSetting />
        </CardContent>
      </Card>
    </div>
  )
}
