import { describe, expect, it, vi } from "vite-plus/test"

import { buildTemplateCommand } from "@/modules/admin/helpers/template-command"
import {
  STARTER_TEMPLATES,
  isInSubnet,
  parseSubnet,
  starterSeedInputSchema,
} from "@/modules/admin/schemas/starter"

vi.mock("@/env", () => ({
  env: { NEXT_PUBLIC_PROXMOX_TEMPLATE_VMID_RANGE: [9000, 9999] },
}))

const network = {
  dnsServers: ["192.168.80.254"],
  gateway: "192.168.80.254",
  name: "Cloud network",
  subnet: "192.168.80.0/24",
}

describe("buildTemplateCommand", () => {
  const [ubuntu, debian] = STARTER_TEMPLATES
  const command = buildTemplateCommand({
    node: "pve1",
    pool: "cloud",
    templates: [
      { ...ubuntu, pveVmid: 9000 },
      { ...debian, pveVmid: 9100 },
    ],
    vlanId: 80,
  })

  it("follows the Proxmox Cloud-Init steps in order for each template", () => {
    const steps = command
      .split("\n")
      .filter((line) => line.startsWith("qm "))
      .filter((line) => line.includes(" 9000"))
      .map((line) => line.split(" --")[0])

    expect(steps).toEqual([
      "qm create 9000",
      "qm set 9000",
      "qm set 9000",
      "qm set 9000",
      "qm set 9000",
      "qm start 9000",
      "qm wait 9000",
      "qm set 9000",
      "qm set 9000",
      "qm template 9000",
    ])
    expect(command).toContain("--scsihw virtio-scsi-pci")
    expect(command).toContain('--ide2 "$STORAGE:cloudinit"')
    expect(command).toContain("--boot order=scsi0")
    expect(command).toContain("--serial0 socket --vga serial0")
  })

  it("installs the guest agent before converting", () => {
    expect(command).toContain(
      "cat > \"$SEED/user-data\" <<'HHN_CLOUD_EOF'\n#cloud-config\n",
    )
    expect(command).toContain("qemu-guest-agent")
    expect(command).toContain("--net0 virtio,bridge=vmbr0,tag=80 ")

    // The seed disk is gone before the cloud-init drive takes its place.
    const order = [
      'qm set 9000 --scsi1 "$STORAGE:0,import-from=$SEED/seed.raw"',
      "qm start 9000",
      "qm wait 9000",
      "qm set 9000 --delete scsi1 --force 1",
      'qm set 9000 --ide2 "$STORAGE:cloudinit"',
      "qm template 9000",
    ].map((line) => command.indexOf(line))
    expect(order).not.toContain(-1)
    expect(order).toEqual(order.toSorted((a, b) => a - b))
  })

  it("imports the image it downloaded, into the platform's pool", () => {
    expect(command).toContain(
      `wget -O /tmp/debian-13-genericcloud-amd64.qcow2 ${debian.imageUrl}`,
    )
    expect(command).toContain(
      'qm set 9100 --scsi0 "$STORAGE:0,import-from=/tmp/debian-13-genericcloud-amd64.qcow2"',
    )
    expect(command).toContain(
      "qm create 9100 --name debian-13 --pool cloud --ostype l26",
    )
    expect(command).toContain('Proxmox node "pve1"')
    expect(command).toMatch(/^# .*\nset -e\n/)
  })
})

describe("subnet helpers", () => {
  it("normalises a CIDR block to its network address", () => {
    expect(parseSubnet("192.168.80.17/24")).toMatchObject({
      address: "192.168.80.0",
      prefix: 24,
    })
    expect(parseSubnet("10.1.2.3/16").address).toBe("10.1.0.0")
  })

  it("knows which addresses are inside a block", () => {
    expect(isInSubnet("192.168.80.254", "192.168.80.0/24")).toBe(true)
    expect(isInSubnet("192.168.81.1", "192.168.80.0/24")).toBe(false)
    expect(isInSubnet("10.0.255.1", "10.0.0.0/16")).toBe(true)
  })
})

describe("starterSeedInputSchema", () => {
  function issues(input: unknown) {
    const result = starterSeedInputSchema.safeParse(input)
    return result.success
      ? []
      : result.error.issues.map((i) => [i.path.join("."), i.message])
  }

  it("accepts the defaults", () => {
    expect(
      issues({
        network,
        templates: [
          { pveVmid: 9000, slug: "ubuntu-26.04-lts" },
          { pveVmid: 9100, slug: "debian-13" },
        ],
      }),
    ).toEqual([])
  })

  it("refuses a gateway outside the subnet", () => {
    expect(
      issues({ network: { ...network, gateway: "10.0.0.1" }, templates: [] }),
    ).toEqual([["network.gateway", "The gateway has to be inside the subnet"]])
  })

  it("refuses VMIDs outside the template range and shared VMIDs", () => {
    expect(
      issues({
        network: null,
        templates: [
          { pveVmid: 100, slug: "ubuntu-26.04-lts" },
          { pveVmid: 100, slug: "debian-13" },
        ],
      }).map(([path]) => path),
    ).toEqual([
      "templates.0.pveVmid",
      "templates.1.pveVmid",
      "templates.1.pveVmid",
    ])
  })

  it("refuses templates that aren't in the starter set", () => {
    expect(
      issues({
        network: null,
        templates: [{ pveVmid: 9000, slug: "centos-7" }],
      }),
    ).toHaveLength(1)
  })
})
