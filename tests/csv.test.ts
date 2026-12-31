import { describe, expect, it } from 'vitest'
import { guessColumn, normalizeDate, parseAmount, parseCsv, validateCsvTransaction } from '../shared/csv'

describe('CSV parsing', () => {
  it('parses quoted commas and escaped quotes', () => {
    const result = parseCsv('Date,Description,Amount\r\n2026-08-01,"Coffee, ""large""",-5.25')
    expect(result.headers).toEqual(['Date', 'Description', 'Amount'])
    expect(result.rows).toEqual([['2026-08-01', 'Coffee, "large"', '-5.25']])
  })

  it('supports newlines inside quoted fields', () => {
    const result = parseCsv('Date,Description\n2026-08-01,"Line one\nLine two"')
    expect(result.rows[0]?.[1]).toBe('Line one\nLine two')
  })

  it('reports malformed records at their physical starting line', () => {
    const result = parseCsv('\uFEFFDate,Description,Amount\r\n2026-08-01,"Line one\r\nLine two",5\r\n\r\n2026-08-02,Missing\r\n2026-08-03,Extra,5,extra\r\n2026-08-04,"Unclosed')
    expect(result.rowLines).toEqual([2, 5, 6])
    expect(result.issues).toEqual([
      { line: 5, message: 'Expected 3 fields, found 2.' },
      { line: 6, message: 'Expected 3 fields, found 4.' },
      { line: 7, message: 'Unclosed quoted field.' }
    ])
  })

  it('reports duplicate headers and unexpected characters around quotes', () => {
    expect(parseCsv('Date, date ,Amount\n2026-08-01,"value"x,5').issues).toEqual([
      { line: 1, message: 'Duplicate header “date”.' },
      { line: 2, message: 'Unexpected characters around a quoted field.' }
    ])
  })

  it('guesses common transaction columns', () => {
    const headers = ['Posted Date', 'Merchant', 'Transaction Amount']
    expect(guessColumn(headers, ['date', 'posted date'])).toBe('Posted Date')
    expect(guessColumn(headers, ['description', 'merchant'])).toBe('Merchant')
    expect(guessColumn(headers, ['amount', 'transaction amount'])).toBe('Transaction Amount')
  })
})

describe('CSV value normalization', () => {
  it('parses currency and accounting-style negative values', () => {
    expect(parseAmount('$1,234.56')).toBe(1234.56)
    expect(parseAmount('($42.10)')).toBe(-42.1)
    expect(parseAmount('not money')).toBeNull()
    expect(parseAmount('€-1,234.56')).toBe(-1234.56)
    expect(parseAmount('9,999,999,999.99')).toBe(9999999999.99)
  })

  it.each(['', ' ', '12,34', '1e2', '4.001', '1 234.56', '0.00', '10,000,000,000.00'])('rejects %j as an amount', (value) => {
    expect(parseAmount(value)).toBeNull()
  })

  it('validates ISO dates', () => {
    expect(normalizeDate('2026-08-04')).toBe('2026-08-04')
    expect(normalizeDate('2026-02-30')).toBeNull()
    expect(normalizeDate('02/30/2026', 'mdy')).toBeNull()
    expect(normalizeDate('02/03/2026', 'mdy')).toBe('2026-02-03')
    expect(normalizeDate('02/03/2026', 'dmy')).toBe('2026-03-02')
    expect(normalizeDate('February 3, 2026')).toBeNull()
    expect(normalizeDate('29/2/2024', 'dmy')).toBe('2024-02-29')
  })

  it('gives the preview field errors together and produces no importable transaction', () => {
    const preview = validateCsvTransaction({ date: '02/30/2026', amount: '12,34', description: ' ' }, 'mdy')
    expect(preview.transaction).toBeNull()
    expect(preview.errors).toHaveLength(3)
    expect(validateCsvTransaction({ date: '2/28/2026', amount: '($42.10)', description: ' Coffee ' }, 'mdy')).toEqual({
      transaction: { date: '2026-02-28', amount: -42.1, description: 'Coffee' },
      errors: []
    })
  })
})
