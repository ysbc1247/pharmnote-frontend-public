export type StatementFileKind = 'external_purchase' | 'internal_supply' | 'account_sale'
export type StatementFilePurpose = '매입처용' | '담당자용' | '약국용' | '출고용' | '운영사용'
export interface StatementFileSource {
  date: string
  kind: StatementFileKind
  seller: string
  buyer: string
  preview: boolean
  cancelled: boolean
}

/** Keep this pure naming contract identical to the web helper and its parity fixtures. */
export function tradeStatementFilename(documents: readonly StatementFileSource[], purpose: StatementFilePurpose): string {
  if (!documents.length) throw new Error('저장할 거래명세서가 없습니다.')
  const ordered = [...documents].sort((a, b) => Number(a.kind === 'account_sale') - Number(b.kind === 'account_sale'))
  const first = ordered[0]
  const last = ordered[ordered.length - 1]
  if (!/^\d{4}-\d{2}-\d{2}$/.test(first.date) || Number.isNaN(Date.parse(`${first.date}T00:00:00Z`))
    || new Date(`${first.date}T00:00:00Z`).toISOString().slice(0, 10) !== first.date) {
    throw new Error('거래명세서의 거래일을 확인해 주세요.')
  }
  const kinds = { external_purchase: '매입', internal_supply: '공급', account_sale: '매출' }
  const bundle = ordered.length > 1
  if (bundle && (ordered.length !== 2 || first.kind === 'account_sale' || last.kind !== 'account_sale')) {
    throw new Error('함께 저장할 거래명세서의 거래 흐름을 확인해 주세요.')
  }
  const state = `${ordered.some(item => item.preview) ? '미리보기_' : ''}${ordered.some(item => item.cancelled) ? '취소_' : ''}`
  return `${state}${first.date.replaceAll('-', '')}_${kinds[first.kind]}${bundle ? '+매출' : ''}_${safeStatementName(first.seller)}_${safeStatementName(last.buyer)}_${bundle ? '묶음' : purpose}.pdf`
}

export function safeStatementName(value: string): string {
  const clean = value.normalize('NFC').replace(/[\\/:*?"<>|\u0000-\u001f\u007f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '_').trim().replace(/[. ]+$/, '')
  let bytes = 0
  let result = ''
  for (const character of clean) {
    const point = character.codePointAt(0)!
    bytes += point <= 0x7f ? 1 : point <= 0x7ff ? 2 : point <= 0xffff ? 3 : 4
    if (bytes > 72) break
    result += character
  }
  return result.replace(/[. ]+$/, '') || '상호 미등록'
}
