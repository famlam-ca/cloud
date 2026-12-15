import { SmartCoercionHandlerPlugin } from "@orpc/json-schema"
import { OpenAPIGenerator } from "@orpc/openapi"
import { OpenAPIHandler } from "@orpc/openapi/fetch"
import { OpenAPIReferenceHandlerPlugin } from "@orpc/openapi/plugins"
import { onError } from "@orpc/server"
import { ZodToJsonSchemaConverter } from "@orpc/zod"
import type { NextRequest } from "next/server"

import { API_MAJOR_VERSION, API_PATH, API_VERSION } from "@/constants/api"
import { GLOBAL_API_KEY_HEADERS } from "@/constants/auth"
import { getBaseUrl } from "@/lib/utils"
import { createTRPCContext } from "@/server/api/init"
import { orpcRouter } from "@/server/api/root"

async function createContext(req: NextRequest) {
  return createTRPCContext({ headers: req.headers })
}

const generator = new OpenAPIGenerator({
  converters: [new ZodToJsonSchemaConverter()],
})

const openAPIHandler = new OpenAPIHandler(orpcRouter, {
  interceptors: [
    onError((error) => {
      console.error(error)
    }),
  ],
  plugins: [
    new SmartCoercionHandlerPlugin({
      converters: [new ZodToJsonSchemaConverter()],
    }),
    new OpenAPIReferenceHandlerPlugin({
      provider: "scalar",
      spec: () =>
        generator.generate(orpcRouter, {
          base: {
            components: {
              securitySchemes: {
                apiKey: {
                  in: "header",
                  name: GLOBAL_API_KEY_HEADERS[0],
                  summary: "API Key Authentication",
                  type: "apiKey",
                },
              },
            },
            info: {
              title: "HHN Cloud API",
              version: API_VERSION,
            },
            servers: [{ url: `${getBaseUrl()}${API_PATH}` }],
          },
        }),
    }),
  ],
})

function retiredVersionResponse(version: string) {
  const major = /^v(\d+)$/.exec(version)?.[1]
  if (!major || Number(major) >= Number(API_MAJOR_VERSION)) return null

  const current = `${getBaseUrl()}${API_PATH}`

  return Response.json(
    {
      code: "GONE",
      message: `API ${version} was retired. Use ${API_PATH} (version ${API_VERSION}); docs: ${current}`,
    },
    {
      headers: { Link: `<${current}>; rel="successor-version"` },
      status: 410,
    },
  )
}

/**
 * `[version]` takes any /api/vN, but only the current major matches the
 * prefix. Older majors get 410, anything else 404.
 */
async function handleOpenAPIRequest(
  request: NextRequest,
  ctx: RouteContext<"/api/[version]/[[...rest]]">,
) {
  const { version } = await ctx.params

  const retired = retiredVersionResponse(version)
  if (retired) return retired

  const { matched, response } = await openAPIHandler.handle(request, {
    context: await createContext(request),
    prefix: API_PATH,
  })

  if (matched) return response

  return new Response("Not Found", { status: 404 })
}

export const HEAD = handleOpenAPIRequest
export const GET = handleOpenAPIRequest
export const POST = handleOpenAPIRequest
export const PUT = handleOpenAPIRequest
export const PATCH = handleOpenAPIRequest
export const DELETE = handleOpenAPIRequest
