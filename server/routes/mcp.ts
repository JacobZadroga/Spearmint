import { timingSafeEqual } from 'node:crypto'
import { createMcpHandler } from '@modelcontextprotocol/server'
import { createSpearmintMcpServer } from '#server/mcp/spearmint'

const handler = createMcpHandler(createSpearmintMcpServer, { responseMode: 'json' })

function authorized(header: string | undefined, configuredToken: string): boolean {
  if (!header?.startsWith('Bearer ') || configuredToken.length < 32) return false
  const supplied = Buffer.from(header.slice(7))
  const expected = Buffer.from(configuredToken)
  return supplied.length === expected.length && timingSafeEqual(supplied, expected)
}

function sameOrigin(origin: string, host: string | undefined): boolean {
  try { return Boolean(host) && new URL(origin).host === host } catch { return false }
}

export default defineEventHandler(async (event) => {
  setHeader(event, 'Cache-Control', 'no-store')
  const contentLength = Number(getHeader(event, 'content-length') ?? 0)
  if (!Number.isFinite(contentLength) || contentLength > 1_048_576) {
    throw createError({ statusCode: 413, message: 'MCP requests are limited to 1 MiB.' })
  }
  const origin = getHeader(event, 'origin')
  const host = getHeader(event, 'host')
  if (origin && !sameOrigin(origin, host)) {
    throw createError({ statusCode: 403, message: 'Cross-origin MCP requests are not allowed.' })
  }
  const token = useRuntimeConfig().mcpBearerToken
  if (!token || token.length < 32) {
    throw createError({ statusCode: 503, message: 'MCP is disabled until NUXT_MCP_BEARER_TOKEN is configured with at least 32 characters.' })
  }
  if (!authorized(getHeader(event, 'authorization'), token)) {
    setHeader(event, 'WWW-Authenticate', 'Bearer realm="spearmint-mcp"')
    throw createError({ statusCode: 401, message: 'A valid MCP bearer token is required.' })
  }
  return handler.fetch(toWebRequest(event))
})
