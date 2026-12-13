import { describe, expect, it } from "vite-plus/test"

import { formatProxmoxErrorMessage } from "@/lib/proxmox-error"

describe("formatProxmoxErrorMessage", () => {
  it("turns a parameter verification error into one readable line", () => {
    const message = `POST https://pve.example:8006/api2/json/nodes/odin/qemu/8000/firewall/rules return Error 400 Parameter verification failed.: ${JSON.stringify(
      {
        data: null,
        errors: { proto: "missing property - 'dport' requires this property" },
        message: "Parameter verification failed.\n",
      },
    )}`

    expect(formatProxmoxErrorMessage(message)).toBe(
      "POST /nodes/odin/qemu/8000/firewall/rules failed with 400: Parameter verification failed. (proto: missing property - 'dport' requires this property)",
    )
  })

  it("lists every field error", () => {
    const message = `PUT https://pve:8006/api2/json/nodes/odin/qemu/1/config return Error 400 Parameter verification failed.: ${JSON.stringify(
      { data: null, errors: { cores: "too big", memory: "too small" } },
    )}`

    expect(formatProxmoxErrorMessage(message)).toBe(
      "PUT /nodes/odin/qemu/1/config failed with 400: Parameter verification failed. (cores: too big; memory: too small)",
    )
  })

  it("falls back to the status text when the body has no message", () => {
    const message = `GET https://pve:8006/api2/json/nodes return Error 500 Internal Server Error: ${JSON.stringify(
      { data: null },
    )}`

    expect(formatProxmoxErrorMessage(message)).toBe(
      "GET /nodes failed with 500: Internal Server Error",
    )
  })

  it("handles the connection-failed shape and string errors", () => {
    const message = `DELETE https://pve:8006/api2/json/nodes/odin/qemu/1 connection failed with 503 Service Unavailable return: ${JSON.stringify(
      { data: null, errors: "node offline\n" },
    )}`

    expect(formatProxmoxErrorMessage(message)).toBe(
      "DELETE /nodes/odin/qemu/1 failed with 503: Service Unavailable (node offline)",
    )
  })

  it("leaves other messages unchanged", () => {
    expect(formatProxmoxErrorMessage("socket hang up")).toBe("socket hang up")
    expect(
      formatProxmoxErrorMessage(
        "GET https://pve/api2/json/x return Error 400 Bad: {not json}",
      ),
    ).toBe("GET https://pve/api2/json/x return Error 400 Bad: {not json}")
  })
})
