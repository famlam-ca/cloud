"use client"

import { IconRotate } from "@tabler/icons-react"
import type { inferRouterOutputs } from "@trpc/server"
import * as React from "react"
import { toast } from "sonner"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "@/components/ui/input-group"
import { Switch } from "@/components/ui/switch"
import { api } from "@/lib/api/client"
import type { PlatformSettingGroup } from "@/modules/platform-settings/schemas/platform-setting"
import {
  PLATFORM_SETTING_GROUPS,
  platformSettingRegistry,
} from "@/modules/platform-settings/schemas/platform-setting"
import type { AppRouter } from "@/server/api/root"

import { timeAgo } from "../../helpers/format"
import { useChanged } from "../shared/form-dialog"

type Setting =
  inferRouterOutputs<AppRouter>["admin"]["settings"]["list"][number]

function display(value: boolean | number) {
  return typeof value === "boolean" ? (value ? "On" : "Off") : String(value)
}

/**
 * Number inputs keep a local draft and only save on blur or Enter, so typing
 * "30" doesn't save "3" first.
 */
function NumberSetting({
  max,
  min,
  onCommit,
  pending,
  unit,
  value,
}: {
  max: number
  min: number
  onCommit: (value: number) => void
  pending: boolean
  unit: string
  value: number
}) {
  const [draft, setDraft] = React.useState(String(value))

  if (useChanged(value)) setDraft(String(value))

  function commit() {
    const next = Number.parseInt(draft, 10)
    if (!Number.isFinite(next) || next < min || next > max) {
      toast.error(`Enter a whole number from ${min} to ${max}`)
      setDraft(String(value))
      return
    }
    if (next !== value) onCommit(next)
  }

  return (
    <InputGroup className="w-40">
      <InputGroupInput
        disabled={pending}
        max={max}
        min={min}
        onBlur={commit}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault()
            commit()
          }
        }}
        type="number"
        value={draft}
      />
      <InputGroupAddon align="inline-end">
        <InputGroupText>{unit}</InputGroupText>
      </InputGroupAddon>
    </InputGroup>
  )
}

function SettingRow({ setting }: { setting: Setting }) {
  const utils = api.useUtils()
  const config = platformSettingRegistry[setting.key]

  const onSuccess = async () => {
    toast.success(`${config.label} saved`)
    await utils.admin.settings.invalidate()
  }
  const onError = (error: { message: string }) => toast.error(error.message)
  const update = api.admin.settings.update.useMutation({ onError, onSuccess })
  const reset = api.admin.settings.reset.useMutation({ onError, onSuccess })
  const pending = update.isPending || reset.isPending

  return (
    <div className="flex flex-col gap-3 py-4 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="font-medium">{config.label}</p>
          {setting.isDefault ? (
            <Badge variant="outline">Default</Badge>
          ) : (
            <Badge variant="secondary">
              Changed {timeAgo(setting.updatedAt)}
            </Badge>
          )}
        </div>
        <p className="text-muted-foreground max-w-2xl text-sm">
          {config.description}
        </p>
        <p className="text-muted-foreground font-mono text-[0.65rem]">
          {setting.key} · default {display(setting.default)}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {setting.isDefault ? null : (
          <Button
            aria-label={`Reset ${config.label}`}
            disabled={pending}
            onClick={() => reset.mutate({ key: setting.key })}
            size="icon-sm"
            variant="ghost"
          >
            <IconRotate />
          </Button>
        )}
        {config.input.kind === "switch" ? (
          <Switch
            aria-label={config.label}
            checked={setting.value === true}
            disabled={pending}
            onCheckedChange={(checked) =>
              update.mutate({ key: setting.key, value: checked })
            }
          />
        ) : (
          <NumberSetting
            max={config.input.max}
            min={config.input.min}
            onCommit={(value) => update.mutate({ key: setting.key, value })}
            pending={pending}
            unit={config.input.unit}
            value={Number(setting.value)}
          />
        )}
      </div>
    </div>
  )
}

export function PlatformSettings() {
  const [settings] = api.admin.settings.list.useSuspenseQuery()

  const groups = Object.keys(PLATFORM_SETTING_GROUPS) as PlatformSettingGroup[]

  return (
    <div className="flex flex-col gap-4">
      {groups.map((group) => {
        const items = settings.filter(
          (s) => platformSettingRegistry[s.key].group === group,
        )
        if (items.length === 0) return null
        return (
          <Card key={group}>
            <CardHeader>
              <CardTitle>{PLATFORM_SETTING_GROUPS[group].label}</CardTitle>
              <CardDescription>
                {PLATFORM_SETTING_GROUPS[group].description}
              </CardDescription>
            </CardHeader>
            <CardContent className="divide-y py-0">
              {items.map((setting) => (
                <SettingRow key={setting.key} setting={setting} />
              ))}
            </CardContent>
          </Card>
        )
      })}
    </div>
  )
}
