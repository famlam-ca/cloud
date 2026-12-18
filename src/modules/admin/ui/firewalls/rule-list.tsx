import {
  IconArrowDownLeft,
  IconArrowUpRight,
  IconNetwork,
  IconServer2,
  IconWorld,
} from "@tabler/icons-react"
import type { inferRouterOutputs } from "@trpc/server"
import { cn } from "cn"
import * as React from "react"

import { Badge } from "@/components/ui/badge"
import {
  ACTION_LABELS,
  PROTOCOL_LABELS,
  describeSource,
  describeTraffic,
} from "@/modules/instances/ui/firewall/labels"
import type { AppRouter } from "@/server/api/root"

type FirewallOutput = inferRouterOutputs<AppRouter>["admin"]["firewall"]["get"]
export type AdminFirewallRule = FirewallOutput["rules"][number]
type PlatformRule = FirewallOutput["platformRules"][number]
type Action = AdminFirewallRule["action"]

const SOURCE_ICONS = {
  any: IconWorld,
  cidr: IconNetwork,
  org: IconServer2,
} as const

function RuleLine({
  action,
  comment,
  dimmed = false,
  peer,
  position,
  traffic,
  trailing,
}: {
  action: Action
  comment: string | null
  dimmed?: boolean
  peer: React.ReactNode
  position: number
  traffic: string
  trailing?: React.ReactNode
}) {
  return (
    <li className="flex items-center gap-3 px-(--card-spacing) py-2.5">
      <span className="w-5 shrink-0 text-center text-sm text-muted-foreground tabular-nums">
        {position}
      </span>
      <div
        className={cn(
          "grid min-w-0 flex-1 gap-1 @2xl/rules:grid-cols-[4rem_minmax(0,9rem)_minmax(0,13rem)_minmax(0,1fr)] @2xl/rules:items-center @2xl/rules:gap-4",
          dimmed && "opacity-50",
        )}
      >
        <div className="flex min-w-0 items-center gap-2 @2xl/rules:contents">
          <Badge
            className="@2xl/rules:justify-self-start"
            variant={action === "ACCEPT" ? "success" : "destructive"}
          >
            {ACTION_LABELS[action]}
          </Badge>
          <span className="truncate font-mono text-sm">{traffic}</span>
        </div>
        <span className="flex min-w-0 items-center gap-1.5 text-sm text-muted-foreground">
          {peer}
        </span>
        {comment ? (
          <span
            className="truncate text-sm text-muted-foreground"
            title={comment}
          >
            {comment}
          </span>
        ) : (
          <span aria-hidden className="hidden @2xl/rules:block" />
        )}
      </div>
      {trailing}
    </li>
  )
}

function RuleListFrame({
  children,
  label,
}: {
  children: React.ReactNode
  label: string
}) {
  return (
    <div className="@container/rules">
      <ol aria-label={label} className="divide-y">
        {children}
      </ol>
    </div>
  )
}

export function AdminRuleList({
  empty,
  label,
  rules,
}: {
  empty: string
  label: string
  rules: AdminFirewallRule[]
}) {
  if (rules.length === 0) {
    return (
      <p className="px-(--card-spacing) py-3 text-sm text-muted-foreground">
        {empty}
      </p>
    )
  }

  return (
    <RuleListFrame label={label}>
      {rules.map((rule, index) => {
        const SourceIcon = SOURCE_ICONS[rule.sourceType]
        return (
          <RuleLine
            action={rule.action}
            comment={rule.comment}
            dimmed={!rule.enabled}
            key={rule.id}
            peer={
              <>
                <SourceIcon aria-hidden className="size-3.5 shrink-0" />
                <span
                  className={cn(
                    "truncate",
                    rule.sourceType === "cidr" && "font-mono",
                  )}
                >
                  {describeSource(rule)}
                </span>
              </>
            }
            position={index + 1}
            traffic={describeTraffic(rule)}
            trailing={
              rule.enabled ? null : (
                <Badge title="Switched off: Proxmox skips it" variant="outline">
                  Off
                </Badge>
              )
            }
          />
        )
      })}
    </RuleListFrame>
  )
}

function platformTraffic(rule: PlatformRule) {
  if (!rule.protocol) return "Any protocol"
  const protocol = PROTOCOL_LABELS[rule.protocol]
  return rule.port ? `${protocol} ${rule.port}` : protocol
}

function PlatformPeer({ rule }: { rule: PlatformRule }) {
  const prefix = rule.direction === "in" ? "from" : "to"

  if (!rule.peer || rule.peer === "0.0.0.0/0") {
    return (
      <>
        <IconWorld aria-hidden className="size-3.5 shrink-0" />
        <span className="truncate">{prefix} anywhere</span>
      </>
    )
  }
  if (rule.peer.startsWith("+")) {
    return (
      <>
        <IconServer2 aria-hidden className="size-3.5 shrink-0" />
        <span className="truncate" title={`IPSet ${rule.peer.slice(1)}`}>
          {prefix} organization instances
        </span>
      </>
    )
  }
  return (
    <>
      <IconNetwork aria-hidden className="size-3.5 shrink-0" />
      <span className="truncate">
        {prefix} <span className="font-mono">{rule.peer}</span>
      </span>
    </>
  )
}

function DirectionBadge({ direction }: { direction: "in" | "out" }) {
  const Icon = direction === "in" ? IconArrowDownLeft : IconArrowUpRight
  return (
    <Badge className="w-12 justify-center" variant="outline">
      <Icon aria-hidden />
      {direction === "in" ? "In" : "Out"}
    </Badge>
  )
}

export function PlatformRuleList({
  label,
  rules,
}: {
  label: string
  rules: PlatformRule[]
}) {
  return (
    <RuleListFrame label={label}>
      {rules.map((rule, index) => (
        <RuleLine
          action={rule.action}
          comment={rule.comment}
          key={`${rule.direction}-${index}`}
          peer={<PlatformPeer rule={rule} />}
          position={index + 1}
          traffic={platformTraffic(rule)}
          trailing={<DirectionBadge direction={rule.direction} />}
        />
      ))}
    </RuleListFrame>
  )
}

export function DefaultPolicyList({
  policy,
}: {
  policy: { in: Action; out: Action }
}) {
  return (
    <RuleListFrame label="Default policy">
      {(["in", "out"] as const).map((direction, index) => (
        <RuleLine
          action={policy[direction]}
          comment="Whatever the rules above did not decide"
          key={direction}
          peer={
            <>
              <IconWorld aria-hidden className="size-3.5 shrink-0" />
              <span className="truncate">
                {direction === "in" ? "from" : "to"} anywhere
              </span>
            </>
          }
          position={index + 1}
          traffic="Any protocol"
          trailing={<DirectionBadge direction={direction} />}
        />
      ))}
    </RuleListFrame>
  )
}
