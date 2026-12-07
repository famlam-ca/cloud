"use client"

import { RolesManager } from "./roles-manager"
import { RolesMatrix } from "./roles-matrix"

export function RolesView() {
  return (
    <div className="flex flex-col gap-4">
      <RolesManager />
      <RolesMatrix />
    </div>
  )
}
