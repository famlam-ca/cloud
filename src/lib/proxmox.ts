import { randomUUID } from "node:crypto"
import type { ProxmoxEngineOptions } from "proxmox-api"
import proxmoxApi from "proxmox-api"
import type { RequestInit as UndiciRequestInit } from "undici"
import { Agent, fetch as undiciFetch } from "undici"

import { env } from "@/env"
import { formatProxmoxErrorMessage } from "@/lib/proxmox-error"

let proxmoxClient: ReturnType<typeof proxmoxApi> | null = null

const proxmoxAgent = new Agent({
  connect: { rejectUnauthorized: false },
})

const UPLOAD_TIMEOUT_MS = 60_000

type FetchInterface = NonNullable<ProxmoxEngineOptions["fetch"]>

function proxmoxFetch(url: string | URL, options?: globalThis.RequestInit) {
  if (process.versions.bun) {
    return fetch(
      url as string,
      {
        ...options,
        tls: { rejectUnauthorized: false },
      } as globalThis.RequestInit,
    )
  }

  return undiciFetch(url, {
    ...options,
    dispatcher: proxmoxAgent,
  } as UndiciRequestInit)
}

function redactHost(message: string): string {
  return message
    .replace(env.PROXMOX_HOST, "[proxmox-host]")
    .replace(/\b\d{1,3}(\.\d{1,3}){3}:\d+\b/g, "[redacted]:[redacted]")
}

function wrapProxmoxErrors<T>(target: T): T {
  if (
    target === null ||
    (typeof target !== "object" && typeof target !== "function")
  ) {
    return target
  }

  return new Proxy(target as object, {
    get(obj, prop, receiver) {
      const value = Reflect.get(obj, prop, receiver)

      if (typeof value !== "function") {
        return wrapProxmoxErrors(value)
      }

      return (...args: unknown[]) => {
        const result = value.apply(obj, args)

        if (result instanceof Promise) {
          return result.catch((error: unknown) => {
            console.error("Proxmox API call failed", {
              error,
              method: String(prop),
            })
            if (error instanceof Error) {
              error.message = redactHost(
                formatProxmoxErrorMessage(error.message),
              )
            }
            throw error
          })
        }
        return wrapProxmoxErrors(result)
      }
    },
  }) as T
}

export function getProxmoxClient() {
  if (proxmoxClient) return proxmoxClient

  const client = proxmoxApi({
    fetch: proxmoxFetch as FetchInterface,
    host: env.PROXMOX_HOST,
    port: 8006,
    schema: "https",
    tokenID: env.PROXMOX_TOKEN_ID,
    tokenSecret: env.PROXMOX_TOKEN_SECRET,
  })

  proxmoxClient = wrapProxmoxErrors(client)
  return proxmoxClient
}

/**
 * Uploads a file to a storage on the platform's node and returns the task that
 * moves it into place. The API client only sends form fields, not files.
 */
export async function uploadToProxmoxStorage({
  content,
  data,
  filename,
  storage,
}: {
  content: "import" | "iso"
  data: Uint8Array
  filename: string
  storage: string
}): Promise<string> {
  const boundary = `hhn-cloud-${randomUUID()}`
  const body = Buffer.concat([
    Buffer.from(
      [
        `--${boundary}`,
        'Content-Disposition: form-data; name="content"',
        "",
        content,
        `--${boundary}`,
        `Content-Disposition: form-data; name="filename"; filename="${filename}"`,
        "Content-Type: application/octet-stream",
        "",
        "",
      ].join("\r\n"),
    ),
    data,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ])

  const url = `https://${env.PROXMOX_HOST}:8006/api2/json/nodes/${env.PROXMOX_NODE}/storage/${storage}/upload`

  try {
    const response = await proxmoxFetch(url, {
      body,
      headers: {
        Authorization: `PVEAPIToken=${env.PROXMOX_TOKEN_ID}=${env.PROXMOX_TOKEN_SECRET}`,
        "Content-Type": `multipart/form-data; boundary=${boundary}`,
      },
      method: "POST",
      signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
    })
    if (!response.ok) {
      // Worded like the API client's errors, so it is formatted like them.
      throw new Error(
        `POST ${url} return Error ${response.status} ${response.statusText}: ${await response.text()}`,
      )
    }
    const result = (await response.json()) as { data: string }
    return result.data
  } catch (error) {
    console.error("Proxmox upload failed", { error, filename, storage })
    if (error instanceof Error) {
      error.message = redactHost(formatProxmoxErrorMessage(error.message))
    }
    throw error
  }
}

export function isProxmoxAlreadyExistsError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error)
  return /already exists/i.test(message)
}

export function isProxmoxPermissionError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error)
  return /failed with 403\b|permission check failed/i.test(message)
}

export function isProxmoxNotFoundError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error)
  return /no such|not found|does not exist/i.test(message)
}
