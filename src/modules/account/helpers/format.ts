const dateFormat = new Intl.DateTimeFormat("en", { dateStyle: "medium" })

export function formatDate(date: Date) {
  return dateFormat.format(date)
}

/** Better Auth stores the provider id; show the directory's product name. */
export function providerLabel(providerId: string) {
  return providerId.toLowerCase().includes("authentik")
    ? "Authentik"
    : providerId
}
