"use client"

import {
  IconDeviceLaptop,
  IconMoon,
  IconStarFilled,
  IconSun,
} from "@tabler/icons-react"
import { cn } from "cn"
import { useTheme } from "next-themes"
import { toast } from "sonner"

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { useHydrated } from "@/hooks/use-hydrated"
import { api } from "@/lib/api/client"

import { SettingRow } from "./setting-row"

const NO_DEFAULT = "__none__"

const THEMES = [
  { icon: IconSun, label: "Light", value: "light" },
  { icon: IconMoon, label: "Dark", value: "dark" },
  { icon: IconDeviceLaptop, label: "System", value: "system" },
] as const

function DefaultOrganizationSetting() {
  const utils = api.useUtils()
  const [{ memberships }] = api.account.me.useSuspenseQuery()
  const current = memberships.find((m) => m.isDefault)

  const setDefault = api.organization.setDefault.useMutation({
    onError: (error) => toast.error(error.message),
    async onSuccess() {
      toast.success("Default organization saved")
      await Promise.all([
        utils.account.me.invalidate(),
        utils.organization.getDefault.invalidate(),
      ])
    },
  })

  return (
    <SettingRow
      description="The organization you land in after signing in."
      htmlFor="default-organization"
      label="Default organization"
    >
      <Select
        disabled={setDefault.isPending || memberships.length === 0}
        onValueChange={(value) => {
          if (value && value !== NO_DEFAULT && value !== current?.id) {
            setDefault.mutate({ organizationId: value })
          }
        }}
        value={current?.id ?? NO_DEFAULT}
      >
        <SelectTrigger className="w-full sm:w-64" id="default-organization">
          <SelectValue>
            {current ? (
              <span className="flex min-w-0 items-center gap-2">
                <IconStarFilled className="size-3.5 shrink-0 text-yellow-500 dark:text-yellow-400" />
                <span className="truncate">{current.name}</span>
              </span>
            ) : (
              <span className="text-muted-foreground">None</span>
            )}
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          {memberships.map((org) => (
            <SelectItem key={org.id} value={org.id}>
              {org.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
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
        className="bg-muted/80 ring-foreground/5 m-0 grid min-w-0 grid-cols-3 gap-1 rounded-xl border-0 p-1 ring-1"
      >
        {THEMES.map(({ icon: Icon, label, value }) => {
          const active = isHydrated && theme === value
          return (
            <button
              aria-pressed={active}
              className={cn(
                "text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 inline-flex h-8 items-center justify-center gap-2 rounded-lg px-3 text-sm font-medium outline-none focus-visible:ring-3",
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
