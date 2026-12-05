import { api, type RequestContext } from './client'
export type { TransactionLedgerPage, TransactionLedgerDetail, TransactionLedgerOptions, TransactionLedgerRow } from './generated'

export type LedgerTab = 'ledger' | 'purchases'
export const ledgerFilterKeys = ['fromDate', 'toDate', 'ownerId', 'accountId', 'supplierId', 'locationId', 'search', 'transactionType', 'channel', 'paymentMethod', 'status', 'number'] as const
export type LedgerFilters = Record<(typeof ledgerFilterKeys)[number], string>

export function readLedgerFilters(search: URLSearchParams, tab: LedgerTab, today: string): LedgerFilters {
  return Object.fromEntries(ledgerFilterKeys.map(key => [key, search.get(`${tab}.${key}`)
    ?? (key === 'fromDate' ? `${today.slice(0, 7)}-01` : key === 'toDate' ? monthEnd(today) : '')])) as LedgerFilters
}

function monthEnd(today: string) {
  const [year, month] = today.split('-').map(Number)
  return `${year}-${String(month).padStart(2, '0')}-${new Date(Date.UTC(year, month, 0)).getUTCDate()}`
}

export function ledgerParams(filters: LedgerFilters, tab: LedgerTab, page = 0) {
  const params = new URLSearchParams({ page: String(page), size: '25' })
  for (const key of ledgerFilterKeys) {
    if (tab === 'ledger' && ['supplierId', 'locationId'].includes(key)) continue
    if (tab === 'purchases' && ['channel', 'paymentMethod'].includes(key)) continue
    if (filters[key]) params.set(key, filters[key])
  }
  return params
}

export function ledgerPath(tab: LedgerTab, filters: LedgerFilters, page = 0) {
  return `/api/v1/transaction-ledger${tab === 'purchases' ? '/purchases' : ''}?${ledgerParams(filters, tab, page)}`
}

export function downloadLedger(context: RequestContext, tab: LedgerTab, filters: LedgerFilters, signal?: AbortSignal) {
  const params = ledgerParams(filters, tab)
  params.delete('page'); params.delete('size')
  params.set('purchase', String(tab === 'purchases'))
  return api.downloadFile(`/api/v1/transaction-ledger/export?${params}`, context, signal)
}
