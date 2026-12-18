import * as z from "zod"

/**
 * Whether an instance accepts SSH connections yet.
 *
 * - `offline`: the instance is not running, so there is nothing to connect to
 * - `starting`: it booted recently and SSH has not answered yet
 * - `ready`: the SSH server answered
 * - `unresponsive`: it has been up for a while and SSH still does not answer
 */
export const sshStatusEnum = z.enum([
  "offline",
  "starting",
  "ready",
  "unresponsive",
])

export const sshStatusSchema = z.object({
  /** When the instance booted. Only looked up while SSH does not answer. */
  bootedAt: z.date().nullable(),
  status: sshStatusEnum,
})

export type SshStatus = z.infer<typeof sshStatusSchema>
