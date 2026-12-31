import { wealthKind, type WealthCreateInput, type WealthOverview, type WealthPosition, type WealthPositionInput, type WealthType, type WealthValuation } from '#shared/wealth'
import { useDatabase, type SpearmintDatabase } from './db'

export async function getWealthOverview(asOf: string, db: SpearmintDatabase = useDatabase()): Promise<WealthOverview> {
  const result = await db.query<Omit<WealthPosition, 'kind'>>(`
    SELECT p.id, p.name, p.type, p.notes, v.value_cents AS valueCents, v.date AS valuedOn
    FROM wealth_positions p
    LEFT JOIN wealth_valuations v ON v.position_id = p.id
      AND v.date = (SELECT MAX(w.date) FROM wealth_valuations w WHERE w.position_id = p.id AND w.date <= $1)
    ORDER BY p.name, p.id
  `, [asOf])
  const positions = result.rows.map(row => ({ ...row, kind: wealthKind(row.type) }))
  const assetsCents = positions.filter(p => p.kind === 'asset').reduce((sum, p) => sum + (p.valueCents ?? 0), 0)
  const liabilitiesCents = positions.filter(p => p.kind === 'liability').reduce((sum, p) => sum + (p.valueCents ?? 0), 0)
  return { asOf, positions, assetsCents, liabilitiesCents, netWorthCents: assetsCents - liabilitiesCents, unvaluedCount: positions.filter(p => p.valueCents === null).length }
}

export async function createWealthPosition(input: WealthCreateInput, db: SpearmintDatabase = useDatabase()): Promise<number> {
  const client = await db.connect()
  try {
    await client.query('BEGIN IMMEDIATE')
    const result = await client.query<{ id: number }>('INSERT INTO wealth_positions (name, type, notes) VALUES ($1, $2, $3) RETURNING id', [input.name, input.type, input.notes])
    const id = result.rows[0]!.id
    await client.query('INSERT INTO wealth_valuations (position_id, date, value_cents) VALUES ($1, $2, $3)', [id, input.date, input.valueCents])
    await client.query('COMMIT')
    return id
  } catch (error) {
    try { await client.query('ROLLBACK') } catch { /* Preserve original error. */ }
    throw error
  } finally { client.release() }
}

export async function updateWealthPosition(id: number, input: WealthPositionInput, db: SpearmintDatabase = useDatabase()): Promise<boolean> {
  // The type is intentionally immutable: changing it could reclassify historical assets as debts.
  const result = await db.query<{ id: number }>('UPDATE wealth_positions SET name = $1, notes = $2 WHERE id = $3 AND type = $4 RETURNING id', [input.name, input.notes, id, input.type])
  return result.rows.length > 0
}

export async function getWealthPositionType(id: number, db: SpearmintDatabase = useDatabase()): Promise<WealthType | null> {
  const result = await db.query<{ type: WealthType }>('SELECT type FROM wealth_positions WHERE id = $1', [id])
  return result.rows[0]?.type ?? null
}

export async function listWealthValuations(id: number, db: SpearmintDatabase = useDatabase()): Promise<WealthValuation[]> {
  return (await db.query<WealthValuation>('SELECT date, value_cents AS valueCents FROM wealth_valuations WHERE position_id = $1 ORDER BY date DESC', [id])).rows
}

export async function saveWealthValuation(id: number, input: WealthValuation, db: SpearmintDatabase = useDatabase()): Promise<boolean> {
  const result = await db.query<{ date: string }>(`
    INSERT INTO wealth_valuations (position_id, date, value_cents)
    SELECT id, $2, $3 FROM wealth_positions WHERE id = $1
    ON CONFLICT(position_id, date) DO UPDATE SET value_cents = excluded.value_cents
    RETURNING date
  `, [id, input.date, input.valueCents])
  return result.rows.length > 0
}
