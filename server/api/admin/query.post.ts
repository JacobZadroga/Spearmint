import { timingSafeEqual } from 'node:crypto'
import type { AdminQueryResult } from '#shared/types'
import { isUnsafeAdminStatement } from '#shared/sql-console'
import { useDatabase } from '#server/utils/db'
import { adminQuerySchema, parseRequest } from '#server/utils/validation'

const MAX_RETURNED_ROWS = 500

function keysMatch(provided: string, expected: string): boolean {
  const providedBytes = Buffer.from(provided)
  const expectedBytes = Buffer.from(expected)
  return providedBytes.length === expectedBytes.length && timingSafeEqual(providedBytes, expectedBytes)
}

export default defineEventHandler(async (event): Promise<AdminQueryResult> => {
  const expectedKey = useRuntimeConfig().adminQueryKey.trim()
  if (!expectedKey) {
    throw createError({
      statusCode: 503,
      statusMessage: 'SQL console disabled',
      message: 'Set NUXT_ADMIN_QUERY_KEY in .env and restart Spearmint to enable the SQL console.'
    })
  }

  const providedKey = getHeader(event, 'x-spearmint-admin-key') ?? ''
  if (!keysMatch(providedKey, expectedKey)) {
    throw createError({ statusCode: 401, statusMessage: 'Unauthorized', message: 'The Admin query key is incorrect.' })
  }

  const input = parseRequest(adminQuerySchema, await readBody(event))
  if (isUnsafeAdminStatement(input.sql)) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Unsupported statement',
      message: 'Transaction, session, LISTEN, and COPY commands are not supported in the Admin SQL console.'
    })
  }

  const client = await useDatabase().connect()
  const startedAt = performance.now()
  let transactionStarted = false
  let queryOnly = false

  try {
    if (!input.allowWrite) {
      await client.query('PRAGMA query_only = ON')
      queryOnly = true
    }
    await client.query(input.allowWrite ? 'BEGIN IMMEDIATE' : 'BEGIN')
    transactionStarted = true
    const result = await client.query(input.sql)

    await client.query(input.allowWrite ? 'COMMIT' : 'ROLLBACK')
    transactionStarted = false
    if (queryOnly) {
      await client.query('PRAGMA query_only = OFF')
      queryOnly = false
    }

    const rows = result.rows.slice(0, MAX_RETURNED_ROWS)
    const rowCount = result.rowCount ?? result.rows.length
    return {
      command: result.command,
      fields: result.fields.map(field => field.name),
      rows,
      rowCount,
      returnedRows: rows.length,
      truncated: result.rows.length > rows.length,
      durationMs: Math.round((performance.now() - startedAt) * 10) / 10,
      mode: input.allowWrite ? 'write-enabled' : 'read-only'
    }
  } catch (error) {
    if (transactionStarted) {
      try {
        await client.query('ROLLBACK')
      } catch {
        // The original query error is more useful to the user.
      }
    }
    if (queryOnly) {
      try { await client.query('PRAGMA query_only = OFF') } catch { /* Preserve the query error. */ }
    }

    const message = error instanceof Error ? error.message : 'The database rejected the query.'
    throw createError({ statusCode: 400, statusMessage: 'Query failed', message })
  } finally {
    client.release()
  }
})
