/** Semver of the public REST API. */
export const API_VERSION = "2.0.0"

export const API_MAJOR_VERSION = API_VERSION.slice(0, API_VERSION.indexOf("."))

/** Base path of the REST API and its reference docs. */
export const API_PATH = `/api/v${API_MAJOR_VERSION}` as const
