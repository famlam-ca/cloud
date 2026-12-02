"use client"

import { MembersList } from "./members-list"
import { RolesManager } from "./roles-manager"
import { RolesMatrix } from "./roles-matrix"

export function MembersView() {
  return (
    <div className="flex flex-col gap-6">
      <MembersList />
      <RolesManager />
      <RolesMatrix />
    </div>
  )
}
