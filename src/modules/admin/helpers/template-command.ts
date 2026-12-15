/**
 * Shell commands that turn a distribution's cloud image into a Proxmox
 * template. @see https://pve.proxmox.com/wiki/Cloud-Init_Support.
 * ! Runs as root on the node instances are cloned on.
 */
export function buildTemplateCommand({
  node,
  pool,
  templates,
}: {
  node: string
  pool: string
  templates: readonly {
    imageUrl: string
    name: string
    pveVmid: number
    slug: string
  }[]
}) {
  const lines = [
    `# Run as root on the Proxmox node "${node}".`,
    "set -e",
    'STORAGE="local-lvm" # storage for the template disks',
  ]

  for (const template of templates) {
    const vmid = template.pveVmid
    const image = `/tmp/${template.imageUrl.split("/").at(-1)}`

    lines.push(
      "",
      `# ${template.name} (VMID ${vmid})`,
      `wget -O ${image} ${template.imageUrl}`,
      `qm create ${vmid} --name ${template.slug} --pool ${pool} --ostype l26 --memory 2048 --net0 virtio,bridge=vmbr0 --scsihw virtio-scsi-pci`,
      `qm set ${vmid} --scsi0 "$STORAGE:0,import-from=${image}"`,
      `qm set ${vmid} --ide2 "$STORAGE:cloudinit"`,
      `qm set ${vmid} --boot order=scsi0`,
      `qm set ${vmid} --serial0 socket --vga serial0`,
      `qm template ${vmid}`,
      `rm ${image}`,
    )
  }

  return `${lines.join("\n")}\n`
}
