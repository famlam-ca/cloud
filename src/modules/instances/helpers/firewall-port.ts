const MAX_PORT = 65535
const SEGMENT = /^(\d{1,5})(?:\s*[-:]\s*(\d{1,5}))?$/

export type ParsedPortRange = { error: string } | { value: string | null }

/**
 * Read what a user typed as a rule's ports and turn it into Proxmox's `dport`
 * syntax: single ports and ranges, comma separated, ranges written `a:b`.
 * `8000-8080` is accepted as well, because that is how most people write a
 * range. Empty means all ports (`null`).
 */
export function parsePortRange(input: string): ParsedPortRange {
  const trimmed = input.trim()
  if (!trimmed) return { value: null }

  const parts: string[] = []
  for (const raw of trimmed.split(",")) {
    const segment = raw.trim()
    const match = segment.match(SEGMENT)
    if (!match) {
      return {
        error: `"${segment || raw}" is not a port. Use a number like 443 or a range like 8000-8080.`,
      }
    }

    const start = Number(match[1])
    const end = match[2] === undefined ? start : Number(match[2])

    for (const port of [start, end]) {
      if (port < 1 || port > MAX_PORT) {
        return { error: `Ports go from 1 to ${MAX_PORT}; ${port} is outside.` }
      }
    }
    if (end < start) {
      return { error: `The range ${start}-${end} ends before it starts.` }
    }

    parts.push(start === end ? String(start) : `${start}:${end}`)
  }

  return { value: parts.join(",") }
}

/** A stored `dport` for people: `8000:8080,443` becomes `8000–8080, 443`. */
export function formatPortRange(portRange: string): string {
  return portRange
    .split(",")
    .map((part) => part.trim().replace(":", "–"))
    .join(", ")
}
