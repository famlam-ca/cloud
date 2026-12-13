// proxmox-api throws `${method} ${url} return Error ${status} ${statusText}: ${JSON.stringify(body)}`
// (or `connection failed with ... return: ...`), which buries the reason in
// escaped JSON. This turns that into one readable line.
const LIBRARY_ERROR =
  /^([A-Z]+) (\S+) (?:return Error|connection failed with) (\d{3}) (.*?)(?::| return:) (\{[\s\S]*\})$/

function describeErrors(errors: unknown): string[] {
  if (typeof errors === "string") {
    const text = errors.trim()
    return text ? [text] : []
  }

  if (errors && typeof errors === "object") {
    return Object.entries(errors).map(
      ([field, reason]) => `${field}: ${String(reason).trim()}`,
    )
  }

  return []
}

/**
 * Rewrites a proxmox-api error message, e.g.
 * `POST /nodes/odin/qemu/8000/firewall/rules failed with 400: Parameter verification failed. (proto: missing property - 'dport' requires this property)`.
 * Messages in any other shape are returned unchanged.
 */
export function formatProxmoxErrorMessage(message: string): string {
  const match = LIBRARY_ERROR.exec(message)
  if (!match) return message

  const [, method, url, status, statusText, rawBody] = match

  let body: { errors?: unknown; message?: unknown }
  try {
    body = JSON.parse(rawBody) as typeof body
  } catch {
    return message
  }

  // Only the API path matters; it also keeps the host out of the message.
  const path = url.replace(/^\w+:\/\/[^/]+(?:\/api2\/json)?/, "")
  const reason =
    (typeof body.message === "string" ? body.message.trim() : "") ||
    statusText.trim()
  const details = describeErrors(body.errors)

  let text = `${method} ${path} failed with ${status}`
  if (reason) text += `: ${reason}`
  if (details.length > 0) text += ` (${details.join("; ")})`

  return text
}
