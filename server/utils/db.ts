import { DatabaseSync } from 'node:sqlite'
import { dirname, resolve } from 'node:path'
import { mkdirSync } from 'node:fs'

export interface DatabaseField { name: string }
export interface DatabaseResult<Row = Record<string, unknown>> {
  rows: Row[]
  rowCount: number
  command: string
  fields: DatabaseField[]
}

export interface DatabaseClient {
  query<Row = Record<string, unknown>>(sql: string, values?: unknown[]): Promise<DatabaseResult<Row>>
  exec(sql: string): void
  release(): void
}

type Release = () => void

class Mutex {
  private tail = Promise.resolve()

  async acquire(): Promise<Release> {
    let release!: Release
    const next = new Promise<void>((resolve) => { release = resolve })
    const previous = this.tail
    this.tail = previous.then(() => next)
    await previous
    return release
  }
}

function commandName(sql: string): string {
  return sql.trimStart().match(/^[A-Za-z]+/)?.[0]?.toUpperCase() ?? 'QUERY'
}

function bindValue(value: unknown): string | number | bigint | null | Uint8Array {
  if (value === null || value === undefined) return null
  if (typeof value === 'boolean') return value ? 1 : 0
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'bigint' || value instanceof Uint8Array) return value
  throw new TypeError(`Unsupported SQLite parameter type: ${typeof value}`)
}

function prepareSql(sql: string, values: unknown[]): { sql: string, values: Array<string | number | bigint | null | Uint8Array> } {
  const ordered: unknown[] = []
  const rewritten = sql.replace(/\$(\d+)/g, (_match, index: string) => {
    ordered.push(values[Number(index) - 1])
    return '?'
  })
  return { sql: rewritten, values: (ordered.length ? ordered : values).map(bindValue) }
}

function execute<Row>(database: DatabaseSync, sql: string, values: unknown[] = []): DatabaseResult<Row> {
  const prepared = prepareSql(sql, values)
  const statement = database.prepare(prepared.sql)
  const columns = statement.columns()
  const command = commandName(sql)
  if (columns.length) {
    const rows = statement.all(...prepared.values) as unknown as Row[]
    return { rows, rowCount: rows.length, command, fields: columns.map(column => ({ name: column.name })) }
  }
  const result = statement.run(...prepared.values)
  return { rows: [], rowCount: Number(result.changes), command, fields: [] }
}

export class SpearmintDatabase {
  readonly path: string
  readonly sqlite: DatabaseSync
  private readonly mutex = new Mutex()

  constructor(path: string) {
    this.path = path === ':memory:' ? path : resolve(path)
    if (this.path !== ':memory:') mkdirSync(dirname(this.path), { recursive: true })
    this.sqlite = new DatabaseSync(this.path, { timeout: 5_000, enableForeignKeyConstraints: true })
    this.sqlite.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 5000;')
  }

  async query<Row = Record<string, unknown>>(sql: string, values: unknown[] = []): Promise<DatabaseResult<Row>> {
    const release = await this.mutex.acquire()
    try { return execute<Row>(this.sqlite, sql, values) } finally { release() }
  }

  async connect(): Promise<DatabaseClient> {
    const release = await this.mutex.acquire()
    let released = false
    return {
      query: (sql, values = []) => Promise.resolve(execute(this.sqlite, sql, values)),
      exec: sql => this.sqlite.exec(sql),
      release: () => {
        if (released) return
        released = true
        release()
      }
    }
  }

  exec(sql: string): void { this.sqlite.exec(sql) }
  close(): void { this.sqlite.close() }
}

const globalDatabase = globalThis as typeof globalThis & { __spearmintDatabase?: SpearmintDatabase }

export function useDatabase(): SpearmintDatabase {
  if (globalDatabase.__spearmintDatabase) return globalDatabase.__spearmintDatabase
  const { databasePath } = useRuntimeConfig()
  if (!databasePath) {
    throw createError({ statusCode: 503, statusMessage: 'Database unavailable', message: 'NUXT_DATABASE_PATH is not configured.' })
  }
  globalDatabase.__spearmintDatabase = new SpearmintDatabase(databasePath)
  return globalDatabase.__spearmintDatabase
}

export function setDatabaseForTests(database?: SpearmintDatabase): void {
  globalDatabase.__spearmintDatabase = database
}

export async function withTransaction<T>(callback: (client: DatabaseClient) => Promise<T>): Promise<T> {
  const client = await useDatabase().connect()
  try {
    await client.query('BEGIN IMMEDIATE')
    const result = await callback(client)
    await client.query('COMMIT')
    return result
  } catch (error) {
    try { await client.query('ROLLBACK') } catch { /* Preserve the original error. */ }
    throw error
  } finally {
    client.release()
  }
}
