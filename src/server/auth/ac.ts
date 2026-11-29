import { createAccessControl } from "better-auth/plugins"
import {
  adminAc,
  defaultStatements,
  memberAc,
  ownerAc,
} from "better-auth/plugins/organization/access"

import { PERMISSION_KEYS, toStatements } from "@/server/permissions/registry"
import { SYSTEM_ROLE_PERMISSIONS } from "@/server/permissions/roles"

const statements = {
  ...defaultStatements,
  ...toStatements(PERMISSION_KEYS),
} as const

export const ac = createAccessControl(statements)

export const ownerRole = ac.newRole({
  ...ownerAc.statements,
  ...toStatements(SYSTEM_ROLE_PERMISSIONS.owner),
})

export const adminRole = ac.newRole({
  ...adminAc.statements,
  ...toStatements(SYSTEM_ROLE_PERMISSIONS.admin),
})

export const memberRole = ac.newRole({
  ...memberAc.statements,
  ...toStatements(SYSTEM_ROLE_PERMISSIONS.member),
})
