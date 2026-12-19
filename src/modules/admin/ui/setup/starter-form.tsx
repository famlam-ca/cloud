"use client"

import { IconAlertTriangle, IconChevronDown } from "@tabler/icons-react"
import * as React from "react"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  ResponsiveDialogBody,
  ResponsiveDialogDescription,
  ResponsiveDialogFooter,
  ResponsiveDialogForm,
  ResponsiveDialogHeader,
  ResponsiveDialogTitle,
} from "@/components/ui/responsive-dialog"
import { Spinner } from "@/components/ui/spinner"
import { Switch } from "@/components/ui/switch"
import { env } from "@/env"
import { api } from "@/lib/api/client"

import { formatMemory } from "../../helpers/format"
import type {
  ProxmoxTemplateState,
  StarterContext,
  StarterSeedResult,
  StarterTemplate,
  StarterTemplateSlug,
} from "../../schemas/starter"
import {
  STARTER_PLANS,
  STARTER_TEMPLATES,
  starterSeedInputSchema,
} from "../../schemas/starter"
import { TemplateCommandBlock } from "./template-command-block"

const [VMID_MIN, VMID_MAX] = env.NEXT_PUBLIC_PROXMOX_TEMPLATE_VMID_RANGE

type TemplateChoice = { enabled: boolean; vmid: string }

type NetworkValues = {
  dnsServers: string
  gateway: string
  name: string
  subnet: string
}

function defaultVmid(preferred: number, offset: number) {
  if (preferred >= VMID_MIN && preferred <= VMID_MAX) return preferred
  return Math.min(VMID_MIN + offset, VMID_MAX)
}

function splitList(value: string) {
  return value
    .split(/[\s,]+/)
    .map((item) => item.trim())
    .filter(Boolean)
}

export function proxmoxStateFor(
  context: StarterContext,
  vmid: number,
): ProxmoxTemplateState {
  if (context.proxmox.error) return "unknown"
  const vm = context.proxmox.vms.find((v) => v.vmid === vmid)
  if (!vm) return "missing"
  return vm.template ? "template" : "vm"
}

const STATE_BADGE = {
  missing: { label: "Not in Proxmox", variant: "warning" },
  template: { label: "In Proxmox", variant: "success" },
  unknown: { label: "Not checked", variant: "outline" },
  vm: { label: "Not a template", variant: "destructive" },
} as const

const STATE_HINT = {
  missing:
    "Added as inactive. Build it from its cloud image in the next step, or create it with the commands below.",
  template: "Already a template in Proxmox, so it's added as active.",
  unknown: "Proxmox couldn't be checked, so it's added as inactive.",
  vm: "",
} as const

export function StarterForm({
  context,
  onCancel,
  onSeeded,
}: {
  context: StarterContext
  onCancel: () => void
  onSeeded: (result: StarterSeedResult) => void
}) {
  const id = React.useId()
  const utils = api.useUtils()
  const { network: networkContext, proxmox } = context

  const [choices, setChoices] = React.useState(
    () =>
      Object.fromEntries(
        STARTER_TEMPLATES.map((t, index) => [
          t.slug,
          {
            enabled: true,
            vmid: String(defaultVmid(t.defaultVmid, index * 100)),
          },
        ]),
      ) as Record<StarterTemplateSlug, TemplateChoice>,
  )
  const [network, setNetwork] = React.useState<NetworkValues>(() => ({
    dnsServers: networkContext.suggested.dnsServers.join(", "),
    gateway: networkContext.suggested.gateway,
    name: networkContext.suggested.name,
    subnet: networkContext.suggested.subnet,
  }))
  const [showErrors, setShowErrors] = React.useState(false)

  const seed = api.admin.setup.seed.useMutation({
    onSuccess: async (result) => {
      onSeeded(result)
      await Promise.all([
        utils.admin.invalidate(),
        utils.operatingSystem.invalidate(),
        utils.resourcePlan.invalidate(),
        utils.network.invalidate(),
      ])
    },
  })

  const enabled = STARTER_TEMPLATES.filter((t) => choices[t.slug].enabled)
  const payload = {
    network: networkContext.existing
      ? null
      : {
          dnsServers: splitList(network.dnsServers),
          gateway: network.gateway.trim(),
          name: network.name,
          subnet: network.subnet.trim(),
        },
    templates: enabled.map((t) => ({
      pveVmid: Number(choices[t.slug].vmid.trim() || Number.NaN),
      slug: t.slug,
    })),
  }
  const parsed = starterSeedInputSchema.safeParse(payload)

  const issues = new Map<string, string>()
  for (const issue of parsed.success ? [] : parsed.error.issues) {
    const [head, index, ...rest] = issue.path.map(String)
    const key =
      head === "templates"
        ? ["templates", enabled[Number(index)]?.slug, ...rest].join(".")
        : issue.path.slice(0, 2).join(".")
    if (!issues.has(key)) issues.set(key, issue.message)
  }

  function errorFor(key: string, value: string) {
    return showErrors || value.trim() !== "" ? issues.get(key) : undefined
  }

  const states = Object.fromEntries(
    enabled.map((t) => [
      t.slug,
      proxmoxStateFor(context, Number(choices[t.slug].vmid)),
    ]),
  ) as Partial<Record<StarterTemplateSlug, ProxmoxTemplateState>>
  const blocked = enabled.some((t) => states[t.slug] === "vm")
  const missing = enabled.filter((t) => states[t.slug] !== "template")

  function setChoice(slug: StarterTemplateSlug, next: Partial<TemplateChoice>) {
    setChoices((prev) => ({ ...prev, [slug]: { ...prev[slug], ...next } }))
  }

  function setNetworkField(key: keyof NetworkValues, value: string) {
    setNetwork((prev) => ({ ...prev, [key]: value }))
  }

  function submit(event: React.FormEvent) {
    event.preventDefault()
    if (seed.isPending) return
    if (!parsed.success || blocked) {
      setShowErrors(true)
      return
    }
    seed.mutate(parsed.data)
  }

  return (
    <ResponsiveDialogForm onSubmit={submit}>
      <ResponsiveDialogHeader>
        <ResponsiveDialogTitle>Set up the platform</ResponsiveDialogTitle>
        <ResponsiveDialogDescription>
          Adds what members need to create their first instance. Everything can
          be changed or removed afterwards.
        </ResponsiveDialogDescription>
      </ResponsiveDialogHeader>
      <ResponsiveDialogBody>
        <FieldGroup className="gap-8">
          <FieldSet className="gap-4">
            <FieldLegend>Operating system templates</FieldLegend>
            <FieldDescription className="-mt-3">
              Each one points at a cloud-init template on node{" "}
              <span className="font-mono">{proxmox.node}</span>. Turn off any
              you don&apos;t want.
            </FieldDescription>
            {proxmox.error ? (
              <Alert variant="warning">
                <IconAlertTriangle />
                <AlertTitle>Couldn&apos;t reach Proxmox</AlertTitle>
                <AlertDescription>
                  {proxmox.error}. Templates are added as inactive.
                </AlertDescription>
              </Alert>
            ) : null}
            {STARTER_TEMPLATES.map((template) => (
              <TemplateChoiceRow
                choice={choices[template.slug]}
                error={errorFor(
                  `templates.${template.slug}.pveVmid`,
                  choices[template.slug].vmid,
                )}
                id={`${id}-${template.slug}`}
                key={template.slug}
                onChange={(next) => setChoice(template.slug, next)}
                state={states[template.slug]}
                template={template}
              />
            ))}
            {missing.length > 0 ? (
              <Collapsible className="flex flex-col gap-2">
                <CollapsibleTrigger
                  render={
                    <Button
                      className="group/trigger w-fit px-0"
                      size="sm"
                      type="button"
                      variant="link"
                    />
                  }
                >
                  Commands to create {missing.length === 1 ? "it" : "them"} in
                  Proxmox
                  <IconChevronDown className="transition-transform group-data-panel-open/trigger:rotate-180" />
                </CollapsibleTrigger>
                <CollapsibleContent className="flex flex-col gap-2">
                  <p className="text-sm text-muted-foreground">
                    Run these first and the templates are added as active.
                  </p>
                  <TemplateCommandBlock
                    node={proxmox.node}
                    pool={proxmox.pool}
                    templates={missing.map((t) => ({
                      ...t,
                      pveVmid: Number(choices[t.slug].vmid),
                    }))}
                    vlanId={networkContext.vlanId}
                  />
                </CollapsibleContent>
              </Collapsible>
            ) : null}
          </FieldSet>

          <FieldSet className="gap-4">
            <FieldLegend>Resource plans</FieldLegend>
            <FieldDescription className="-mt-3">
              Added as active. Adjust them or add your own under Plans.
            </FieldDescription>
            <ul className="grid gap-2 text-sm sm:grid-cols-2">
              {STARTER_PLANS.map((plan) => (
                <li className="rounded-lg border px-3 py-2" key={plan.slug}>
                  <div className="font-medium">{plan.name}</div>
                  <div className="text-muted-foreground">
                    {plan.cores} vCPU · {formatMemory(plan.memory)} ·{" "}
                    {plan.disk} GB
                  </div>
                </li>
              ))}
            </ul>
          </FieldSet>

          <FieldSet className="gap-4">
            <FieldLegend>Cloud network</FieldLegend>
            {networkContext.existing ? (
              <FieldDescription className="-mt-3">
                Already set up: {networkContext.existing.name} (
                <span className="font-mono">
                  {networkContext.existing.network}/
                  {networkContext.existing.cidr}
                </span>
                , VLAN {networkContext.vlanId}).
              </FieldDescription>
            ) : (
              <>
                <FieldDescription className="-mt-3">
                  VLAN {networkContext.vlanId}. Must match the Kea subnet in
                  OPNsense
                  {networkContext.error ? "." : ", which these come from."}
                </FieldDescription>
                {networkContext.error ? (
                  <Alert variant="warning">
                    <IconAlertTriangle />
                    <AlertTitle>Couldn&apos;t read OPNsense</AlertTitle>
                    <AlertDescription>
                      {networkContext.error}. Fill in the network by hand.
                    </AlertDescription>
                  </Alert>
                ) : null}
                <div className="grid gap-4 sm:grid-cols-2">
                  <NetworkField
                    error={errorFor("network.name", network.name)}
                    id={`${id}-network-name`}
                    label="Name"
                    onChange={(v) => setNetworkField("name", v)}
                    value={network.name}
                  />
                  <NetworkField
                    error={errorFor("network.subnet", network.subnet)}
                    id={`${id}-network-subnet`}
                    label="Subnet"
                    mono
                    onChange={(v) => setNetworkField("subnet", v)}
                    placeholder="192.168.80.0/24"
                    value={network.subnet}
                  />
                  <NetworkField
                    error={errorFor("network.gateway", network.gateway)}
                    id={`${id}-network-gateway`}
                    label="Gateway"
                    mono
                    onChange={(v) => setNetworkField("gateway", v)}
                    placeholder="192.168.80.254"
                    value={network.gateway}
                  />
                  <NetworkField
                    description="Separate several with commas."
                    error={errorFor("network.dnsServers", network.dnsServers)}
                    id={`${id}-network-dns`}
                    label="DNS servers"
                    mono
                    onChange={(v) => setNetworkField("dnsServers", v)}
                    placeholder="192.168.80.254"
                    value={network.dnsServers}
                  />
                </div>
              </>
            )}
          </FieldSet>

          {seed.error ? (
            <Alert variant="destructive">
              <IconAlertTriangle />
              <AlertTitle>Couldn&apos;t set up the platform</AlertTitle>
              <AlertDescription>{seed.error.message}</AlertDescription>
            </Alert>
          ) : null}
        </FieldGroup>
      </ResponsiveDialogBody>
      <ResponsiveDialogFooter>
        <Button
          disabled={seed.isPending}
          onClick={onCancel}
          type="button"
          variant="ghost"
        >
          Cancel
        </Button>
        <Button disabled={seed.isPending || blocked} type="submit">
          {seed.isPending ? <Spinner /> : null}
          {seed.isPending ? "Setting up…" : "Set up platform"}
        </Button>
      </ResponsiveDialogFooter>
    </ResponsiveDialogForm>
  )
}

function TemplateChoiceRow({
  choice,
  error,
  id,
  onChange,
  state,
  template,
}: {
  choice: TemplateChoice
  error: string | undefined
  id: string
  onChange: (next: Partial<TemplateChoice>) => void
  state: ProxmoxTemplateState | undefined
  template: StarterTemplate
}) {
  const vmid = choice.vmid.trim() || "…"
  const message =
    error ??
    (state === "vm"
      ? `VMID ${vmid} is a VM, not a template. Pick another VMID.`
      : undefined)

  return (
    <div className="flex flex-col gap-3 rounded-lg border p-3">
      <Field orientation="horizontal">
        <FieldContent>
          <FieldLabel htmlFor={`${id}-enabled`}>{template.name}</FieldLabel>
          <FieldDescription>{template.description}</FieldDescription>
        </FieldContent>
        <Switch
          checked={choice.enabled}
          id={`${id}-enabled`}
          onCheckedChange={(checked) => onChange({ enabled: checked })}
        />
      </Field>
      {choice.enabled ? (
        <Field data-invalid={!!message || undefined}>
          <FieldLabel htmlFor={`${id}-vmid`}>Template VMID</FieldLabel>
          <div className="flex flex-wrap items-center gap-2">
            <Input
              aria-invalid={!!message || undefined}
              className="w-32"
              id={`${id}-vmid`}
              max={VMID_MAX}
              min={VMID_MIN}
              onChange={(e) => onChange({ vmid: e.target.value })}
              type="number"
              value={choice.vmid}
            />
            {state && !error ? (
              <Badge variant={STATE_BADGE[state].variant}>
                {STATE_BADGE[state].label}
              </Badge>
            ) : null}
          </div>
          {message ? (
            <FieldError>{message}</FieldError>
          ) : state ? (
            <FieldDescription>{STATE_HINT[state]}</FieldDescription>
          ) : null}
        </Field>
      ) : null}
    </div>
  )
}

function NetworkField({
  description,
  error,
  id,
  label,
  mono,
  onChange,
  placeholder,
  value,
}: {
  description?: string
  error: string | undefined
  id: string
  label: string
  mono?: boolean
  onChange: (value: string) => void
  placeholder?: string
  value: string
}) {
  return (
    <Field data-invalid={!!error || undefined}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input
        aria-invalid={!!error || undefined}
        className={mono ? "font-mono" : undefined}
        id={id}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        value={value}
      />
      {error ? (
        <FieldError>{error}</FieldError>
      ) : description ? (
        <FieldDescription>{description}</FieldDescription>
      ) : null}
    </Field>
  )
}
