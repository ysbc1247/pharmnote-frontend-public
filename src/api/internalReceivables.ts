import { api, type RequestContext } from './client'
export type { InternalReceivableReport, InternalReceivableEntryPage, InternalReceivableOwnerRow } from './generated'

export const internalFilterKeys = ['fromDate', 'toDate', 'ownerId', 'balance', 'channel', 'entryType', 'number', 'search', 'sort'] as const
export type InternalReceivableFilters = Record<(typeof internalFilterKeys)[number], string>
export function internalFilters(params: URLSearchParams, today: string): InternalReceivableFilters {
  const [year, month] = today.split('-').map(Number)
  const defaults: Partial<InternalReceivableFilters> = {
    fromDate: `${today.slice(0, 7)}-01`, toDate: `${today.slice(0, 7)}-${new Date(Date.UTC(year, month, 0)).getUTCDate()}`,
    balance: 'all', channel: 'all', entryType: 'all', sort: 'updated_desc',
  }
  return Object.fromEntries(internalFilterKeys.map(key => [key, params.get(key) ?? defaults[key] ?? ''])) as InternalReceivableFilters
}
export function internalParams(filters: InternalReceivableFilters, page = 0): URLSearchParams {
  const params = new URLSearchParams({ page: String(page), size: '20' })
  for (const key of internalFilterKeys) if (filters[key]) params.set(key, filters[key])
  return params
}
export function downloadInternalReceivables(context: RequestContext, filters: InternalReceivableFilters, scope: 'owners' | 'ledger', accountId?: string, signal?: AbortSignal) {
  const params = internalParams(filters)
  params.delete('page'); params.delete('size'); params.set('scope', scope)
  if (accountId) params.set('accountId', accountId)
  return api.download(`/api/v1/admin/internal-receivables/report/export?${params}`, context, signal)
}
