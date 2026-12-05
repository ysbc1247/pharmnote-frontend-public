import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useApiQuery } from '../api/useApiQuery'
import type { CreatePaymentRequest } from '../api/generated'
import { downloadLedger, ledgerFilterKeys, ledgerPath, readLedgerFilters, type LedgerFilters as Filters, type LedgerTab, type TransactionLedgerOptions, type TransactionLedgerPage } from '../api/transactionLedger'
import { useAuth } from '../auth/authContextState'
import { PageHeader } from '../shared/PageHeader'
import { QueryState } from '../shared/QueryState'
import { ListPagination } from '../shared/ListPagination'
import { useScopedOperation } from '../shared/useScopedOperation'
import { LedgerFilters } from './transactions/LedgerFilters'
import { writeFilters } from './transactions/ledgerUrl'
import { LedgerDetailDialog, PaymentDialog } from './transactions/LedgerDialogs'
import { ledgerLabel, money } from './transactions/ledgerDisplay'

export function TransactionsPage() {
  const { session } = useAuth()
  return <TransactionsWorkspace key={`${session?.tenant.id}:${session?.user.id}`} />
}

function TransactionsWorkspace() {
  const { hasRole, requestContext } = useAuth()
  const [params, setParams] = useSearchParams()
  const latest = useRef(params)
  useEffect(() => { latest.current = params }, [params])
  const tab: LedgerTab = params.get('tab') === 'purchases' ? 'purchases' : 'ledger'
  const options = useApiQuery<TransactionLedgerOptions>(tab === 'purchases' ? '/api/v1/transaction-ledger/options?purchase=true' : '/api/v1/transaction-ledger/options')
  const today = options.data?.today
  const filters = readLedgerFilters(params, tab, today ?? '2000-01-01')
  const rawPage = Number(params.get(`${tab}.page`) ?? '0')
  const page = Number.isInteger(rawPage) && rawPage >= 0 ? rawPage : 0
  const invalidOwner = Boolean(options.data && !options.data.ownerLocked && filters.ownerId && !options.data.owners?.some(owner => owner.id === filters.ownerId))
  useEffect(() => {
    if (!invalidOwner) return
    const next = new URLSearchParams(latest.current)
    for (const key of ['ownerId', 'accountId', 'supplierId', 'locationId', 'page']) next.delete(`${tab}.${key}`)
    latest.current = next
    setParams(next, { replace: true })
  }, [invalidOwner, tab, setParams])
  const query = useApiQuery<TransactionLedgerPage>(today && !invalidOwner ? ledgerPath(tab, filters, page) : null)
  const [selected, setSelected] = useState<{ kind: string; id: string } | null>(null)
  const [paymentOpen, setPaymentOpen] = useState(false)
  const pendingPayment = useRef<CreatePaymentRequest | null>(null)
  const [exporting, setExporting] = useState(false)
  const [exportError, setExportError] = useState<string | null>(null)
  const exportController = useRef<AbortController | null>(null)
  const exportOperation = useScopedOperation(requestContext?.accessToken ?? '')
  useEffect(() => () => exportController.current?.abort(), [])
  const update = (fn: (p: URLSearchParams) => void) => {
    const next = new URLSearchParams(latest.current); fn(next); latest.current = next; setParams(next)
  }
  const apply = (value: Filters) => update(p => writeFilters(p, tab, value))
  const reset = () => update(p => { ledgerFilterKeys.forEach(key => p.delete(`${tab}.${key}`)); p.delete(`${tab}.page`) })
  async function download() {
    if (!requestContext) return
    const op = exportOperation.begin(); if (!op) return
    const controller = new AbortController(); exportController.current = controller
    setExporting(true); setExportError(null)
    try {
      const { blob, filename } = await downloadLedger(requestContext, tab, filters, controller.signal)
      if (!op.isCurrent()) return
      if (tab === 'ledger' && !filename) throw new Error('엑셀 파일명을 확인할 수 없습니다. 잠시 후 다시 시도해 주세요.')
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a'); anchor.href = url; anchor.download = tab === 'ledger' ? filename! : `PharmNote-${tab}-${filters.fromDate}-${filters.toDate}.xlsx`
      document.body.append(anchor); anchor.click(); anchor.remove()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (caught) { if (op.isCurrent() && !controller.signal.aborted) setExportError(caught instanceof Error ? caught.message : '엑셀을 만들지 못했습니다. 다시 시도해 주세요.') }
    finally { op.finish(); if (op.isCurrent()) setExporting(false) }
  }
  async function refresh() { await Promise.all([query.reload(), options.reload()]) }
  const data = query.data
  const summary = data?.summary
  const purchase = tab === 'purchases'
  return <main className="page ledger-page">
    <PageHeader eyebrow="거래" title="판매·수금" description="거래처 원장과 매입 내역을 조회하고 엑셀로 내려받습니다." actions={<div className="ledger-header-actions">
      {hasRole('admin') && <Link className="secondary-button" to="/transactions/manual">수동 판매 등록</Link>}
      <button className="primary-button" type="button" onClick={() => setPaymentOpen(true)}>수금 등록</button>
    </div>} />
    <div className="tab-bar" role="tablist" aria-label="거래 목록">
      <button role="tab" aria-selected={!purchase} className={!purchase ? 'active' : ''} type="button" onClick={() => update(p => p.set('tab', 'ledger'))}>거래처 원장(판매·수금)</button>
      <button role="tab" aria-selected={purchase} className={purchase ? 'active' : ''} type="button" onClick={() => update(p => p.set('tab', 'purchases'))}>매입</button>
    </div>
    <QueryState loading={options.loading} error={options.error} correlationId={options.correlationId} onRetry={() => void options.reload()} />
    {today && options.data && !invalidOwner && <LedgerFilters key={`${tab}:${params.toString()}`} value={filters} tab={tab} options={options.data} onApply={apply} onReset={reset} />}
    <QueryState loading={query.loading} error={query.error} correlationId={query.correlationId} onRetry={() => void query.reload()} />
    {!query.loading && !query.error && data && <>
      {!purchase && summary && <section className="panel ledger-summary" aria-label="원장 잔액 요약"><h2>원장 잔액 요약</h2><p>선택한 약국 전체의 잔액입니다. 유형·경로·수금방법·상태·거래번호로 숨겨진 거래도 포함합니다.</p><dl>
        <dt>기간 시작 잔액</dt><dd>{money(summary.openingBalance)}</dd><dt>기간 판매액</dt><dd>{money(summary.saleAmount)}</dd><dt>기간 반품액</dt><dd>{money(summary.returnAmount)}</dd><dt>기간 수금액</dt><dd>{money(summary.paymentAmount)}</dd><dt>조정 증감</dt><dd>{money(summary.adjustmentAmount)}</dd><dt>기간 종료 잔액</dt><dd>{money(summary.closingBalance)}{(summary.closingBalance ?? 0) < 0 && ' (예수금)'}</dd><dt>현재 잔액</dt><dd>{money(summary.currentBalance)}{(summary.currentBalance ?? 0) < 0 && ' (예수금)'}</dd>
      </dl></section>}
      <section className="panel ledger-results" aria-label="조회 결과 합계"><div className="ledger-results-heading"><div><h2>조회 결과 합계</h2><p>모든 조회 조건을 적용한 전체 {data.totalElements?.toLocaleString('ko-KR')}건 · 현재 페이지에 한정하지 않습니다.</p></div><button className="secondary-button" disabled={exporting} type="button" onClick={() => void download()}>{exporting ? '엑셀 생성 중…' : exportError ? '엑셀 다운로드 다시 시도' : '엑셀 다운로드'}</button></div>
        {data.totals && <dl>{purchase ? <><dt>매입액</dt><dd>{money(data.totals.purchaseAmount)}</dd><dt>반품액</dt><dd>{money(data.totals.purchaseReturnAmount)}</dd><dt>순매입액</dt><dd>{money(data.totals.netPurchaseAmount)}</dd></> : <><dt>판매액</dt><dd>{money(data.totals.saleAmount)}</dd><dt>반품액</dt><dd>{money(data.totals.returnAmount)}</dd><dt>수금액</dt><dd>{money(data.totals.paymentAmount)}</dd><dt>조정 증감</dt><dd>{money(data.totals.adjustmentAmount)}</dd></>}</dl>}
        {exportError && <p role="alert" className="form-error">{exportError}</p>}
      </section>
      <section className="panel table-panel"><div className="ledger-table-scroll" tabIndex={0} role="region" aria-label="거래 목록 가로 스크롤"><table className="ledger-table">
        <thead><tr><th>거래일시</th><th>{purchase ? '매입번호' : '거래번호'}</th><th>{purchase ? '매입처명·코드' : '거래처명·코드'}</th><th>거래 당시 담당자</th><th>유형</th><th>{purchase ? '입고처' : '경로·수금방법'}</th>
          {purchase ? <><th>관련 약국</th><th className="numeric">매입액</th><th className="numeric">반품액</th><th className="numeric">순매입액</th></> : <><th className="numeric">판매액</th><th className="numeric">반품액</th><th className="numeric">수금액</th><th className="numeric">조정 증감</th><th className="numeric">약국 거래 후 잔액</th></>}<th>상태</th><th>메모</th></tr></thead>
        <tbody>{data.items?.map(row => <tr key={`${row.kind}:${row.id}`} className={selected?.id === row.id ? 'selected' : ''} onClick={() => { if (row.kind && row.id) setSelected({ kind: row.kind, id: row.id }) }}>
          <td>{row.businessDate}<small>{row.occurredAt ? new Intl.DateTimeFormat('ko-KR', { timeZone: data.timezone, hour: '2-digit', minute: '2-digit' }).format(new Date(row.occurredAt)) : '—'}</small></td>
          <td><button className="text-button" type="button" onClick={event => { event.stopPropagation(); if (row.kind && row.id) setSelected({ kind: row.kind, id: row.id }) }}>{row.number || '번호 미등록 · 상세'}</button></td>
          <td>{purchase ? row.supplierName : row.accountName}<small>{purchase ? row.supplierCode : row.accountCode}</small></td><td>{purchase && row.channel === 'warehouse_receipt' ? '회사/공통' : row.ownerName || '담당자 미등록'}</td><td>{row.originalId ? '취소 거래' : ledgerLabel(row.transactionType)}</td><td>{purchase ? row.locationName || '약국 직송 / 입고처 없음' : `${ledgerLabel(row.channel)} / ${ledgerLabel(row.paymentMethod)}`}</td>
          {purchase ? <><td>{row.accountName || '연결 약국 없음'}</td><td className="numeric">{money(row.purchaseAmount)}</td><td className="numeric">{money(row.purchaseReturnAmount)}</td><td className="numeric strong">{money(row.netPurchaseAmount)}</td></> : <><td className="numeric">{money(row.saleAmount)}</td><td className="numeric">{money(row.returnAmount)}</td><td className="numeric">{money(row.paymentAmount)}</td><td className="numeric">{money(row.adjustmentAmount)}</td><td className="numeric strong">{money(row.balanceAfter)}{(row.balanceAfter ?? 0) < 0 && <small>예수금</small>}</td></>}
          <td>{ledgerLabel(row.status)}</td><td className="ledger-memo">{row.memo || '—'}</td>
        </tr>)}</tbody></table></div>
        {!data.items?.length && <p className="empty-state">조회 조건에 맞는 거래가 없습니다.</p>}
        <ListPagination count={data.totalElements ?? 0} page={page + 1} pageSize={data.size ?? 25} onChange={value => update(p => p.set(`${tab}.page`, String(value - 1)))} />
      </section>
    </>}
    {paymentOpen && <PaymentDialog command={pendingPayment} accountId={purchase ? '' : filters.accountId} onDismiss={() => setPaymentOpen(false)} onSaved={refresh} />}
    {selected && <LedgerDetailDialog key={`${selected.kind}:${selected.id}`} selected={selected} onSelect={setSelected} onDismiss={() => setSelected(null)} onSaved={refresh} />}
  </main>
}
