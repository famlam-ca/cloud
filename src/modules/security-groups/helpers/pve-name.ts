import { randomBytes } from "node:crypto"

/**
 * First character must be a letter, rest can be letters,
 * numbers, hyphens or underscores. Length must be 2-18 characters.
 */
const PVE_SECURITY_GROUP_NAME = /^[A-Za-z][A-Za-z0-9\-_]{1,17}$/

const PREFIX = "sg"
const RANDOM_LENGTH = 12
// lowercase base32: 12 characters carry 60 random bits
const ALPHABET = "abcdefghijklmnopqrstuvwxyz234567"

export function isValidPveSecurityGroupName(name: string): boolean {
  return PVE_SECURITY_GROUP_NAME.test(name)
}

/** Generates a string like `sgk3v9q2m7xa4bfd` */
export function generatePveSecurityGroupName(
  random: (size: number) => Uint8Array = randomBytes,
): string {
  const bytes = random(RANDOM_LENGTH)
  let name = PREFIX
  for (const byte of bytes) name += ALPHABET[byte % ALPHABET.length]
  return name
}
