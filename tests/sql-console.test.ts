import { describe, expect, it } from 'vitest'
import { isUnsafeAdminStatement } from '../shared/sql-console'

describe('Admin SQL console statement safety', () => {
  it('allows ordinary read and write statements', () => {
    expect(isUnsafeAdminStatement('SELECT * FROM category')).toBe(false)
    expect(isUnsafeAdminStatement('UPDATE category SET name = name')).toBe(false)
  })

  it('blocks transaction and session statements after comments', () => {
    expect(isUnsafeAdminStatement('BEGIN')).toBe(true)
    expect(isUnsafeAdminStatement('-- inspect\nCOMMIT')).toBe(true)
    expect(isUnsafeAdminStatement('/* inspect */ SET search_path = public')).toBe(true)
    expect(isUnsafeAdminStatement('COPY category TO STDOUT')).toBe(true)
  })
})
