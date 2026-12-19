import { SEED_LABEL, prepareSeedFiles } from "./template-prepare"

/**
 * Shell commands that turn a distribution's cloud image into a Proxmox
 * template. @see https://pve.proxmox.com/wiki/Cloud-Init_Support.
 * Like a build from the admin area, each VM boots once to install the guest
 * agent and is only converted once it has turned itself off.
 * ! Runs as root on the node instances are cloned on.
 */
export function buildTemplateCommand({
  node,
  pool,
  templates,
  vlanId,
}: {
  node: string
  pool: string
  templates: readonly {
    imageUrl: string
    name: string
    pveVmid: number
    slug: string
  }[]
  /** The instances' network, where the VM gets online over DHCP. */
  vlanId: number
}) {
  const lines = [
    `# Run as root on the Proxmox node "${node}".`,
    "set -e",
    'STORAGE="local-lvm" # storage for the template disks',
    "",
    "# Seed disk that makes cloud-init install the guest agent on the first boot",
    "SEED=$(mktemp -d)",
    ...Object.entries(prepareSeedFiles("hhn-cloud-template")).flatMap(
      ([name, text]) => [
        `cat > "$SEED/${name}" <<'HHN_CLOUD_EOF'`,
        text.trimEnd(),
        "HHN_CLOUD_EOF",
      ],
    ),
    `genisoimage -quiet -R -V ${SEED_LABEL} -o "$SEED/seed.raw" "$SEED/user-data" "$SEED/meta-data"`,
  ]

  for (const template of templates) {
    const vmid = template.pveVmid
    const image = `/tmp/${template.imageUrl.split("/").at(-1)}`

    lines.push(
      "",
      `# ${template.name} (VMID ${vmid})`,
      `wget -O ${image} ${template.imageUrl}`,
      `qm create ${vmid} --name ${template.slug} --pool ${pool} --ostype l26 --cpu x86-64-v2-AES --memory 2048 --agent enabled=1 --net0 virtio,bridge=vmbr0,tag=${vlanId} --scsihw virtio-scsi-pci`,
      `qm set ${vmid} --scsi0 "$STORAGE:0,import-from=${image}"`,
      `qm set ${vmid} --scsi1 "$STORAGE:0,import-from=$SEED/seed.raw"`,
      `qm set ${vmid} --boot order=scsi0`,
      `qm set ${vmid} --serial0 socket --vga serial0`,
      `qm start ${vmid}`,
      `qm wait ${vmid} --timeout 900 # it turns itself off once the agent is installed`,
      `qm set ${vmid} --delete scsi1 --force 1`,
      `qm set ${vmid} --ide2 "$STORAGE:cloudinit"`,
      `qm template ${vmid}`,
      `rm ${image}`,
    )
  }

  lines.push("", 'rm -r "$SEED"')

  return `${lines.join("\n")}\n`
}
