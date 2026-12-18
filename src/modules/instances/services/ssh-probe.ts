import { connect } from "node:net"

const SSH_PORT = 22
const PROBE_TIMEOUT_MS = 3000
const MAX_GREETING_LENGTH = 8192
/** Shorter than any reboot, so an answer never outlives the boot it is from. */
const ANSWER_TTL_MS = 3000

/**
 * Whether an SSH server answers at `host`. Waits for its greeting
 * ("SSH-2.0-…") instead of only an open port: with systemd socket activation
 * the port accepts connections before the SSH server itself is up.
 * Never logs in.
 */
export function probeSsh({
  host,
  port = SSH_PORT,
  timeoutMs = PROBE_TIMEOUT_MS,
}: {
  host: string
  port?: number
  timeoutMs?: number
}): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = connect({ host, port })
    let greeting = ""

    function finish(answered: boolean) {
      clearTimeout(timer)
      socket.destroy()
      resolve(answered)
    }

    const timer = setTimeout(() => finish(false), timeoutMs)

    socket.on("data", (chunk) => {
      greeting += chunk.toString("latin1")
      // A server may send other lines before its version (RFC 4253, 4.2).
      if (/^SSH-/m.test(greeting)) finish(true)
      else if (greeting.length > MAX_GREETING_LENGTH) finish(false)
    })
    socket.on("error", () => finish(false))
    socket.on("close", () => finish(false))
  })
}

const recentProbes = new Map<string, Promise<boolean>>()

/**
 * `probeSsh`, shared between callers that ask about the same host at the same
 * time, with a positive answer kept for a few seconds. OpenSSH 9.8 and later
 * temporarily refuses sources that keep connecting without logging in
 * (PerSourcePenalties), so many open pages must not mean many connections.
 */
export function isSshAnswering(
  host: string,
  options: { port?: number; timeoutMs?: number } = {},
): Promise<boolean> {
  const key = `${host}:${options.port ?? SSH_PORT}`
  const recent = recentProbes.get(key)
  if (recent) return recent

  const probe = probeSsh({ host, ...options }).then((answered) => {
    if (answered) {
      setTimeout(() => recentProbes.delete(key), ANSWER_TTL_MS).unref()
    } else {
      recentProbes.delete(key)
    }
    return answered
  })
  recentProbes.set(key, probe)
  return probe
}
