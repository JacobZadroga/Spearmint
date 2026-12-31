import { isCalendarDate, transactionAmountError } from './transaction-validation'
import type { ImportTransaction } from './types'

export interface CsvIssue {
  line: number
  message: string
}

export interface ParsedCsv {
  headers: string[]
  rows: string[][]
  rowLines: number[]
  issues: CsvIssue[]
}

export function parseCsv(input: string): ParsedCsv {
  const records: Array<{ fields: string[], line: number }> = []
  const issues: CsvIssue[] = []
  const text = input.replace(/^\uFEFF/, '')
  let fields: string[] = []
  let field = ''
  let state: 'start' | 'unquoted' | 'quoted' | 'closed' = 'start'
  let line = 1
  let recordLine = 1
  let malformed = false

  function finishRecord() {
    if (fields.length || field.trim() || state === 'closed') {
      records.push({ fields: [...fields, field], line: recordLine })
    }
    fields = []
    field = ''
    state = 'start'
    malformed = false
  }

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]!
    const next = text[index + 1]
    const newline = char === '\r' || char === '\n'

    if (state === 'quoted') {
      if (char === '"' && next === '"') {
        field += '"'
        index += 1
      } else if (char === '"') {
        state = 'closed'
      } else {
        field += char
        if (newline) {
          if (char === '\r' && next === '\n') {
            field += next
            index += 1
          }
          line += 1
        }
      }
      continue
    }

    if (newline) {
      finishRecord()
      if (char === '\r' && next === '\n') index += 1
      line += 1
      recordLine = line
    } else if (char === ',') {
      fields.push(field)
      field = ''
      state = 'start'
    } else if (char === '"' && state === 'start') {
      state = 'quoted'
    } else {
      if (!malformed && (state === 'closed' || char === '"')) {
        issues.push({ line: recordLine, message: 'Unexpected characters around a quoted field.' })
        malformed = true
      }
      field += char
      state = 'unquoted'
    }
  }

  if (state === 'quoted') {
    issues.push({ line: recordLine, message: 'Unclosed quoted field.' })
  } else {
    finishRecord()
  }

  const [header, ...recordsWithoutHeader] = records
  const headers = (header?.fields ?? []).map((value, index) => value.trim() || `Column ${index + 1}`)
  const normalizedHeaders = new Set<string>()
  for (const name of headers) {
    const key = name.toLowerCase()
    if (normalizedHeaders.has(key)) issues.push({ line: header!.line, message: `Duplicate header “${name}”.` })
    normalizedHeaders.add(key)
  }

  for (const record of recordsWithoutHeader) {
    if (record.fields.length !== headers.length) {
      issues.push({
        line: record.line,
        message: `Expected ${headers.length} fields, found ${record.fields.length}.`
      })
    }
  }

  return {
    headers,
    rows: recordsWithoutHeader.map(record => record.fields),
    rowLines: recordsWithoutHeader.map(record => record.line),
    issues: issues.sort((a, b) => a.line - b.line)
  }
}

export function guessColumn(headers: string[], candidates: string[]): string {
  const normalized = candidates.map(value => value.toLowerCase().replaceAll(/[^a-z0-9]/g, ''))
  return headers.find((header) => {
    const value = header.toLowerCase().replaceAll(/[^a-z0-9]/g, '')
    return normalized.includes(value)
  }) ?? ''
}

export function parseAmount(value: string): number | null {
  const trimmed = value.trim()
  const accounting = /^\((.*)\)$/.exec(trimmed)
  const amount = accounting ? accounting[1]!.trim() : trimmed
  const match = /^([+-])?\s*([$£€])?\s*([+-])?\s*((?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?|\.\d{1,2})(?:\s*([$£€]))?$/.exec(amount)
  if (!match) return null
  const [, leadingSign, prefix, innerSign, digits, suffix] = match
  if ((leadingSign && innerSign) || (accounting && (leadingSign || innerSign)) || (prefix && suffix)) return null
  const negative = accounting || leadingSign === '-' || innerSign === '-'
  const parsed = Number(digits!.replaceAll(',', '')) * (negative ? -1 : 1)
  return transactionAmountError(parsed) ? null : parsed
}

export type CsvDateFormat = 'iso' | 'mdy' | 'dmy'

export function normalizeDate(value: string, format: CsvDateFormat = 'iso'): string | null {
  const trimmed = value.trim()
  if (format === 'iso') return isCalendarDate(trimmed) ? trimmed : null
  const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(trimmed)
  if (!match) return null
  const [, first, second, year] = match
  const [month, day] = format === 'mdy' ? [first!, second!] : [second!, first!]
  const date = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`
  return isCalendarDate(date) ? date : null
}

export function validateCsvTransaction(fields: { date: string, amount: string, description: string }, format: CsvDateFormat) {
  const date = normalizeDate(fields.date, format)
  const amount = parseAmount(fields.amount)
  const description = fields.description.trim()
  const errors: string[] = []
  if (!date) errors.push('Enter a valid date in the selected format.')
  if (amount === null) errors.push('Enter a nonzero amount with valid grouping, up to two decimal places and a maximum of 9,999,999,999.99.')
  if (!description || description.length > 1000) errors.push('Enter a description of 1 to 1,000 characters.')
  const transaction: ImportTransaction | null = date && amount !== null && !errors.length
    ? { date, amount, description }
    : null
  return { transaction, errors }
}
