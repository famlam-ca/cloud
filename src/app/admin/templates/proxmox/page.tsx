import type { Metadata } from "next"

import { ProxmoxTemplates } from "@/modules/admin/ui/catalog/proxmox-templates"

export const metadata: Metadata = {
  title: "Templates in Proxmox",
}

export default function Page() {
  return <ProxmoxTemplates />
}
