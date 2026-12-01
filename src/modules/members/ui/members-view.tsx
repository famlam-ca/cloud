"use client"

import { MembersList } from "./members-list"
import { RolesMatrix } from "./roles-matrix"

export function MembersView() {
  return (
    <div className="flex flex-col gap-6">
      <MembersList />
      <RolesMatrix />
    </div>
  )
}
