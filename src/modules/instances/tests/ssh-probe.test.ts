import type { AddressInfo, Server, Socket } from "node:net"
import { createServer } from "node:net"
import { afterEach, describe, expect, it } from "vite-plus/test"

import {
  isSshAnswering,
  probeSsh,
} from "@/modules/instances/services/ssh-probe"

const HOST = "127.0.0.1"
const servers: Server[] = []

async function listen(onConnection: (socket: Socket) => void) {
  const server = createServer((socket) => {
    socket.on("error", () => {})
    onConnection(socket)
  })
  servers.push(server)
  await new Promise<void>((resolve) => server.listen(0, HOST, resolve))
  return (server.address() as AddressInfo).port
}

afterEach(async () => {
  await Promise.all(
    servers
      .splice(0)
      .map((server) => new Promise((resolve) => server.close(resolve))),
  )
})

describe("probeSsh", () => {
  it("is true once the server sends its SSH greeting", async () => {
    const port = await listen((socket) =>
      socket.write("SSH-2.0-OpenSSH_9.6\r\n"),
    )
    expect(await probeSsh({ host: HOST, port })).toBe(true)
  })

  it("accepts a greeting that comes in pieces after other lines", async () => {
    const port = await listen((socket) => {
      socket.write("Welcome\r\nSS")
      setTimeout(() => socket.write("H-2.0-x\r\n"), 20)
    })
    expect(await probeSsh({ host: HOST, port })).toBe(true)
  })

  it("is false when the port is open but nothing answers", async () => {
    const port = await listen(() => {})
    expect(await probeSsh({ host: HOST, port, timeoutMs: 50 })).toBe(false)
  })

  it("is false for another service or a closed connection", async () => {
    const http = await listen((socket) => socket.end("HTTP/1.1 400\r\n\r\n"))
    expect(await probeSsh({ host: HOST, port: http })).toBe(false)
    const closing = await listen((socket) => socket.end())
    expect(await probeSsh({ host: HOST, port: closing })).toBe(false)
  })

  it("is false when the connection is refused", async () => {
    const port = await listen(() => {})
    await new Promise((resolve) => servers.pop()?.close(resolve))
    expect(await probeSsh({ host: HOST, port })).toBe(false)
  })
})

describe("isSshAnswering", () => {
  it("connects once for callers in quick succession", async () => {
    let connections = 0
    const port = await listen((socket) => {
      connections++
      socket.write("SSH-2.0-x\r\n")
    })
    await Promise.all([
      isSshAnswering(HOST, { port }),
      isSshAnswering(HOST, { port }),
    ])
    expect(await isSshAnswering(HOST, { port })).toBe(true)
    expect(connections).toBe(1)
  })

  it("asks again after a negative answer", async () => {
    let ready = false
    const port = await listen((socket) => {
      if (ready) socket.write("SSH-2.0-x\r\n")
      else socket.end()
    })
    expect(await isSshAnswering(HOST, { port })).toBe(false)
    ready = true
    expect(await isSshAnswering(HOST, { port })).toBe(true)
  })
})
