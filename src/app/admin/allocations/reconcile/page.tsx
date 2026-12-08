import type { Metadata } from "next"

import { AllocationReconcile } from "@/modules/admin/ui/networking/reconcile"

export const metadata: Metadata = {
  title: "Reconcile IPs",
}

export default function Page() {
  return <AllocationReconcile />
}
