import { beforeEach, describe, expect, it, vi } from "vite-plus/test"

import { uploadToProxmoxStorage } from "@/lib/proxmox"

const request = vi.hoisted(() => ({
  response: () => new Response("{}"),
  sent: [] as { init: RequestInit; url: string }[],
}))

vi.mock("@/env", () => ({
  env: {
    PROXMOX_HOST: "pve.example.test",
    PROXMOX_NODE: "node",
    PROXMOX_TOKEN_ID: "user@pve!token",
    PROXMOX_TOKEN_SECRET: "secret",
  },
}))

async function fakeFetch(url: string, init: RequestInit) {
  request.sent.push({ init, url })
  return request.response()
}
vi.mock("undici", () => ({ Agent: class {}, fetch: fakeFetch }))

const file = {
  content: "import",
  data: new Uint8Array([0, 13, 10, 255]),
  filename: "seed.raw",
  storage: "local",
} as const

describe("uploadToProxmoxStorage", () => {
  beforeEach(() => {
    request.sent = []
    vi.stubGlobal("fetch", fakeFetch)
    vi.spyOn(console, "error").mockImplementation(() => {})
  })

  it("sends the file as a form and returns the task", async () => {
    request.response = () => Response.json({ data: "UPID:upload" })
    await expect(uploadToProxmoxStorage(file)).resolves.toBe("UPID:upload")

    const [sent] = request.sent
    expect(sent?.url).toBe(
      "https://pve.example.test:8006/api2/json/nodes/node/storage/local/upload",
    )
    const form = await new Response(sent?.init.body, {
      headers: sent?.init.headers,
    }).formData()
    expect(form.get("content")).toBe("import")
    const sentFile = form.get("filename") as File
    expect(sentFile.name).toBe("seed.raw")
    expect(new Uint8Array(await sentFile.arrayBuffer())).toEqual(file.data)
  })

  it("reports a refusal in one line, without the host", async () => {
    request.response = () =>
      new Response(
        JSON.stringify({ data: null, message: "Permission check failed\n" }),
        { status: 403, statusText: "Forbidden" },
      )
    await expect(uploadToProxmoxStorage(file)).rejects.toThrow(
      "POST /nodes/node/storage/local/upload failed with 403: Permission check failed",
    )
  })
})
