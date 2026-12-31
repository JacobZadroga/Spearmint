const unsafeSessionStatement = /^(?:BEGIN\b|START\s+TRANSACTION\b|COMMIT\b|END\b|ROLLBACK\b|ABORT\b|SAVEPOINT\b|RELEASE\b|PREPARE\s+TRANSACTION\b|SET\b|RESET\b|DISCARD\b|DEALLOCATE\b|LISTEN\b|UNLISTEN\b|COPY\b)/i

function stripLeadingComments(sql: string): string {
  let remaining = sql.trimStart()

  while (remaining.startsWith('--') || remaining.startsWith('/*')) {
    if (remaining.startsWith('--')) {
      const newline = remaining.indexOf('\n')
      if (newline === -1) return ''
      remaining = remaining.slice(newline + 1).trimStart()
      continue
    }

    const commentEnd = remaining.indexOf('*/', 2)
    if (commentEnd === -1) return remaining
    remaining = remaining.slice(commentEnd + 2).trimStart()
  }

  return remaining
}

export function isUnsafeAdminStatement(sql: string): boolean {
  return unsafeSessionStatement.test(stripLeadingComments(sql))
}
