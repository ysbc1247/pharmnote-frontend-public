import { useState, type FormEvent } from 'react'
import { readLedgerFilters, type LedgerFilters as Filters, type LedgerTab } from '../../api/transactionLedger'
import type { TransactionLedgerOptions, TransactionLedgerOption } from '../../api/generated'
import { useApiQuery } from '../../api/useApiQuery'
import { CompositionSearchInput } from '../../shared/CompositionSearchInput'

export function LedgerFilters({ value, tab, options, onApply, onReset }: {
  value: Filters; tab: LedgerTab; options: TransactionLedgerOptions; onApply: (filters: Filters) => void; onReset: () => void
}) {
  const [draft, setDraft] = useState(value)
  const [accountSearch, setAccountSearch] = useState('')
  const [supplierSearch, setSupplierSearch] = useState('')
  const set = (key: keyof Filters, text: string) => setDraft(prev => ({ ...prev, [key]: text, ...(key === 'ownerId' ? { accountId: '', supplierId: '', locationId: '' } : {}) }))
  const owner = draft.ownerId ? `&ownerId=${encodeURIComponent(draft.ownerId)}` : ''
  const accounts = useApiQuery<TransactionLedgerOptions>(`/api/v1/transaction-ledger/options?purchase=${tab === 'purchases'}&search=${encodeURIComponent(accountSearch)}${owner}`)
  const suppliers = useApiQuery<TransactionLedgerOptions>(tab === 'purchases' ? `/api/v1/transaction-ledger/options?purchase=true&search=${encodeURIComponent(supplierSearch)}${owner}` : null)
  function submit(event: FormEvent) { event.preventDefault(); onApply(draft) }
  function reset() {
    setDraft(readLedgerFilters(new URLSearchParams(), tab, options.today!))
    setAccountSearch(''); setSupplierSearch(''); onReset()
  }
  function quick(which: 'today' | 'month' | 'last') {
    const today = options.today!
    const [year, month] = today.split('-').map(Number)
    let start = today; let end = today
    if (which !== 'today') {
      const base = new Date(Date.UTC(year, month - (which === 'last' ? 2 : 1), 1))
      start = base.toISOString().slice(0, 10)
      end = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + 1, 0)).toISOString().slice(0, 10)
    }
    setDraft(prev => ({ ...prev, fromDate: start, toDate: end }))
  }
  const input = (key: keyof Filters, label: string, type = 'text') => <label>{label}<input type={type} value={draft[key]} onChange={e => set(key, e.target.value)} /></label>
  const select = (key: keyof Filters, label: string, choices: [string, string][]) => <label>{label}<select value={draft[key]} onChange={e => set(key, e.target.value)}><option value="">전체</option>{choices.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
  return <form className="panel ledger-filters" onSubmit={submit}>
    <div className="ledger-filter-grid">
      {input('fromDate', '시작일', 'date')}{input('toDate', '종료일', 'date')}
      <label>담당자<select disabled={options.ownerLocked} value={options.ownerLocked ? options.owners?.[0]?.id ?? '' : draft.ownerId} onChange={e => set('ownerId', e.target.value)}>
        {!options.ownerLocked && <option value="">전체 담당자 · 회사/공통 포함</option>}{options.owners?.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
      </select></label>
      <label>{tab === 'ledger' ? '약국명·거래처 코드 검색' : '관련 약국 검색'}<CompositionSearchInput value={accountSearch} onCommit={setAccountSearch} label="약국명·거래처 코드 검색" placeholder="약국명 또는 코드" />
        <Choice label="약국 선택" value={draft.accountId} options={accounts.data?.accounts} onChange={v => set('accountId', v)} />
        {accounts.error && <small role="alert">약국 목록을 불러오지 못했습니다. <button type="button" onClick={() => void accounts.reload()}>다시 시도</button></small>}
      </label>
      {tab === 'purchases' && <label>매입처 검색<CompositionSearchInput value={supplierSearch} onCommit={setSupplierSearch} label="매입처명·코드 검색" placeholder="매입처명 또는 코드" />
        <Choice label="매입처 선택" value={draft.supplierId} options={suppliers.data?.suppliers} onChange={v => set('supplierId', v)} />
        {suppliers.error && <small role="alert">매입처 목록을 불러오지 못했습니다. <button type="button" onClick={() => void suppliers.reload()}>다시 시도</button></small>}
      </label>}
      {select('transactionType', tab === 'ledger' ? '거래 유형' : '매입 유형', tab === 'ledger'
        ? [['sale', '판매'], ['return', '반품'], ['payment', '수금'], ['sample', '샘플'], ['adjustment', '취소/조정']]
        : [['direct', '직접 매입'], ['warehouse_receipt', '창고 매입'], ['car_receipt', '차량 매입'], ['courier_direct', '택배 직송']])}
      {tab === 'ledger' && select('channel', '판매 경로', [['visit', '방문'], ['courier', '택배'], ['vehicle_courier', '차량 택배'], ['manual', '수동']])}
      {tab === 'ledger' && select('paymentMethod', '수금 방법', [['cash', '현금'], ['bank_transfer', '계좌 이체'], ['card', '카드'], ['other', '기타']])}
      {tab === 'purchases' && <label>입고처<Choice label="입고 창고·차량" value={draft.locationId} options={suppliers.data?.locations} onChange={v => set('locationId', v)} /></label>}
      {select('status', '상태', [['posted', '확정'], ['reversed', '취소됨'], ...(tab === 'purchases' ? [['draft', '작성 중'] as [string, string]] : [])])}
      {input('number', tab === 'ledger' ? '거래번호' : '매입번호·발주번호')}
    </div>
    <div className="ledger-filter-actions"><div className="button-row"><button type="button" className="secondary-button" onClick={() => quick('today')}>오늘</button><button type="button" className="secondary-button" onClick={() => quick('month')}>이번 달</button><button type="button" className="secondary-button" onClick={() => quick('last')}>지난달</button></div>
      <span className="muted">{options.timezone} · 종료일 전체 포함</span><button type="button" className="secondary-button" onClick={reset}>초기화</button><button type="submit" className="primary-button" disabled={!draft.fromDate || !draft.toDate || draft.fromDate > draft.toDate}>조회</button></div>
    <p className="ledger-filter-help">{tab === 'ledger' ? '담당자는 현재 약국 담당 기준입니다. 이전 담당자의 거래도 포함합니다.' : '직접 매입은 구매자, 차량 매입은 구매자·입고 차량 담당, 약국 직송은 현재 약국 담당 기준입니다. 회사/공통 창고 매입은 관리자만 조회합니다.'}</p>
  </form>
}

export function Choice({ value, options = [], label, onChange, required = false }: { value: string; options?: TransactionLedgerOption[]; label: string; onChange: (value: string) => void; required?: boolean }) {
  return <select aria-label={label} value={value} onChange={e => onChange(e.target.value)} required={required}>
    <option value="">{required ? '선택해 주세요' : '전체'}</option>
    {value && !options.some(o => o.id === value) && <option value={value}>선택한 항목</option>}
    {options.filter(o => o.id).map(o => <option key={o.id} value={o.id}>{o.name}{o.code ? ` (${o.code})` : ''}</option>)}
  </select>
}

