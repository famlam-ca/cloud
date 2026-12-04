import { createAccessControl } from "better-auth/plugins"
import {
  adminAc,
  defaultStatements,
  memberAc,
  ownerAc,
} from "better-auth/plugins/organization/access"

import { PERMISSION_KEYS, toStatements } from "@/server/permissions/registry"
import { SYSTEM_ROLE_PERMISSIONS } from "@/server/permissions/roles"

/**
 * The API key plugin checks `apiKey: [create | read | update | delete]` against
 * these static roles when it creates or deletes a key. Real authorization for
 * keys happens in the `apiKey` tRPC router (custom roles and overrides ca not be
 * seen from here), and the plugin's own HTTP endpoints are disabled. So every
 * role gets every action here, purely so the plugin's internal check passes
 * when the router calls it on a member's behalf.
 */
const API_KEY_PLUGIN_ACTIONS = [
  "create",
  "read",
  "update",
  "delete",
  "revoke",
] as const

const statements = {
  ...defaultStatements,
  ...toStatements(PERMISSION_KEYS),
  apiKey: API_KEY_PLUGIN_ACTIONS,
} as const

export const ac = createAccessControl(statements)

export const ownerRole = ac.newRole({
  ...ownerAc.statements,
  ...toStatements(SYSTEM_ROLE_PERMISSIONS.owner),
  apiKey: API_KEY_PLUGIN_ACTIONS,
})

export const adminRole = ac.newRole({
  ...adminAc.statements,
  ...toStatements(SYSTEM_ROLE_PERMISSIONS.admin),
  apiKey: API_KEY_PLUGIN_ACTIONS,
})

export const memberRole = ac.newRole({
  ...memberAc.statements,
  ...toStatements(SYSTEM_ROLE_PERMISSIONS.member),
  apiKey: API_KEY_PLUGIN_ACTIONS,
})
