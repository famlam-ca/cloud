/**
 * Authentik serves its user interface (profile, password, MFA) at
 * `/if/user/` on the same origin as the OIDC discovery document.
 */
export function directoryUrlFrom(discoveryUrl: string): string | null {
  try {
    return new URL("/if/user/", discoveryUrl).toString()
  } catch {
    return null
  }
}
