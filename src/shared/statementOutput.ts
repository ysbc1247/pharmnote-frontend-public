import { useEffect } from 'react'
import type { PurchaseStatement } from '../api/types'
import { tradeStatementFilename, type StatementFilePurpose } from './tradeStatementFilename'

export function purchaseStatementFilename(statements: readonly PurchaseStatement[], purpose: StatementFilePurpose) {
  return tradeStatementFilename(statements.map(statement => ({
    date: statement.statementDate, kind: statementKind(statement.statementTypeCode),
    seller: statement.supplierNameSnapshot, buyer: statement.buyerLegalNameSnapshot,
    preview: ['draft', 'preview', 'provisional'].includes(statement.statementStatus),
    cancelled: ['cancelled', 'reversed'].includes(statement.statementStatus),
  })), purpose)
}

function statementKind(value: string) {
  if (value === 'external_purchase' || value === 'internal_supply' || value === 'account_sale') return value
  throw new Error('거래명세서의 거래 구분을 확인해 주세요.')
}

export function useDocumentFilename(filename: string | null) {
  useEffect(() => {
    if (!filename) return
    const previous = document.title
    const title = filename.replace(/\.pdf$/, '')
    document.title = title
    return () => { if (document.title === title) document.title = previous }
  }, [filename])
}

export function printNamedStatement(filename: string) {
  document.title = filename.replace(/\.pdf$/, '')
  window.print()
}
