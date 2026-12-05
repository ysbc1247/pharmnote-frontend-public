import { ledgerFilterKeys, type LedgerTab, type LedgerFilters as Filters } from '../../api/transactionLedger'

export function writeFilters(params: URLSearchParams, tab: LedgerTab, value: Filters) {
  for (const key of ledgerFilterKeys) { if (value[key]) params.set(`${tab}.${key}`, value[key]); else params.delete(`${tab}.${key}`) }
  params.delete(`${tab}.page`)
}
