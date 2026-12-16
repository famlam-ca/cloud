import * as z from "zod"

import { env } from "@/env"

/** The starter catalog a fresh deployment can add from the admin dashboard. */

export const STARTER_CATEGORY = {
  icon: "logo:linux",
  name: "Linux",
  slug: "linux",
} as const

export const STARTER_TEMPLATES = [
  {
    codename: "resolute raccoon",
    defaultVmid: 9000,
    description: "Ubuntu Server cloud image",
    family: { icon: "logo:ubuntu", name: "Ubuntu", slug: "ubuntu" },
    imageUrl:
      "https://cloud-images.ubuntu.com/resolute/current/resolute-server-cloudimg-amd64.img",
    isLts: true,
    name: "Ubuntu 26.04 LTS",
    slug: "ubuntu-26.04-lts",
    version: "26.04",
  },
  {
    codename: "trixie",
    defaultVmid: 9100,
    description: "Debian generic cloud image",
    family: { icon: "logo:debian", name: "Debian", slug: "debian" },
    imageUrl:
      "https://cloud.debian.org/images/cloud/trixie/latest/debian-13-genericcloud-amd64.qcow2",
    isLts: false,
    name: "Debian 13",
    slug: "debian-13",
    version: "13",
  },
] as const

export type StarterTemplate = (typeof STARTER_TEMPLATES)[number]
export type StarterTemplateSlug = StarterTemplate["slug"]

export const STARTER_PLANS = [
  {
    cores: 1,
    description:
      "Lightweight services, development environments, and simple utilities.",
    disk: 10,
    icon: "glyph:feather",
    memory: 512,
    name: "Micro",
    slug: "micro",
  },
  {
    cores: 2,
    description:
      "Small applications, personal projects, and development workloads.",
    disk: 20,
    icon: "glyph:box",
    memory: 1024,
    name: "Small",
    slug: "small",
  },
  {
    cores: 4,
    description:
      "General-purpose applications, APIs, and small production services.",
    disk: 40,
    icon: "glyph:server",
    memory: 2048,
    name: "Medium",
    slug: "medium",
  },
  {
    cores: 8,
    description:
      "Production workloads, databases, and applications with higher resource demands.",
    disk: 80,
    icon: "glyph:server-2",
    memory: 4096,
    name: "Large",
    slug: "large",
  },
] as const

/** What Proxmox has at a VMID on the platform's node */
export const proxmoxTemplateStateSchema = z.enum([
  "template",
  "vm",
  "missing",
  "unknown",
])
export type ProxmoxTemplateState = z.infer<typeof proxmoxTemplateStateSchema>

const [VMID_MIN, VMID_MAX] = env.NEXT_PUBLIC_PROXMOX_TEMPLATE_VMID_RANGE

function ipv4ToNumber(ip: string) {
  return ip
    .split(".")
    .reduce((n, octet) => n * 256 + Number.parseInt(octet, 10), 0)
}

function numberToIpv4(value: number) {
  return [24, 16, 8, 0]
    .map((shift) => Math.floor(value / 2 ** shift) % 256)
    .join(".")
}

/** A CIDR block as its network address and prefix ("10.0.0.7/24" > 10.0.0.0). */
export function parseSubnet(cidr: string) {
  const [base = "", prefixText = "32"] = cidr.split("/")
  const prefix = Number.parseInt(prefixText, 10)
  const size = 2 ** (32 - prefix)
  const start = Math.floor(ipv4ToNumber(base) / size) * size
  return { address: numberToIpv4(start), prefix, size, start }
}

export function isInSubnet(ip: string, cidr: string) {
  const { size, start } = parseSubnet(cidr)
  const value = ipv4ToNumber(ip)
  return value >= start && value < start + size
}

export const starterNetworkInputSchema = z
  .object({
    dnsServers: z
      .array(z.ipv4("Not an IPv4 address"))
      .min(1, "Add at least one DNS server")
      .max(4, "At most 4 DNS servers"),
    gateway: z.ipv4("Not an IPv4 address"),
    name: z.string().trim().min(1, "Give the network a name").max(60),
    subnet: z.cidrv4("Use CIDR notation, e.g. 192.168.80.0/24"),
  })
  .refine((v) => isInSubnet(v.gateway, v.subnet), {
    message: "The gateway has to be inside the subnet",
    path: ["gateway"],
  })

export type StarterNetworkInput = z.infer<typeof starterNetworkInputSchema>

export const starterSeedInputSchema = z.object({
  /** Null when the cloud network already exists. */
  network: starterNetworkInputSchema.nullable(),
  templates: z
    .array(
      z.object({
        pveVmid: z
          .int("Enter a VMID")
          .min(VMID_MIN, `Between ${VMID_MIN} and ${VMID_MAX}`)
          .max(VMID_MAX, `Between ${VMID_MIN} and ${VMID_MAX}`),
        slug: z.enum(
          STARTER_TEMPLATES.map((t) => t.slug) as [
            StarterTemplateSlug,
            ...StarterTemplateSlug[],
          ],
        ),
      }),
    )
    .superRefine((templates, ctx) => {
      const seen = new Set<number>()
      for (const [index, template] of templates.entries()) {
        if (seen.has(template.pveVmid)) {
          ctx.addIssue({
            code: "custom",
            message: "Two templates can't share a VMID",
            path: [index, "pveVmid"],
          })
        }
        seen.add(template.pveVmid)
      }
    }),
})

export type StarterSeedInput = z.infer<typeof starterSeedInputSchema>

export const starterSeedResultSchema = z.object({
  network: z.object({ created: z.boolean() }),
  plans: z.object({ created: z.number(), total: z.number() }),
  templates: z.array(
    z.object({
      created: z.boolean(),
      id: z.string().nullable(),
      name: z.string(),
      proxmox: proxmoxTemplateStateSchema,
      pveVmid: z.number(),
      slug: z.string(),
      status: z.enum(["active", "inactive"]),
    }),
  ),
})

export type StarterSeedResult = z.infer<typeof starterSeedResultSchema>

export const starterContextSchema = z.object({
  network: z.object({
    error: z.string().nullable(),
    existing: z
      .object({ cidr: z.number(), name: z.string(), network: z.string() })
      .nullable(),
    suggested: z.object({
      dnsServers: z.array(z.string()),
      gateway: z.string(),
      name: z.string(),
      subnet: z.string(),
    }),
    vlanId: z.number(),
  }),
  proxmox: z.object({
    error: z.string().nullable(),
    node: z.string(),
    pool: z.string(),
    vms: z.array(
      z.object({
        name: z.string().nullable(),
        template: z.boolean(),
        vmid: z.number(),
      }),
    ),
  }),
})

export type StarterContext = z.infer<typeof starterContextSchema>
