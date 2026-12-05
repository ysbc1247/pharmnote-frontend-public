import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ApiError } from '../api/client'
import type { SupplierPayableAccount, SupplierPayableLedgerEntry, SupplierPayableResponsibleUser, SupplierPayment } from '../api/types'
import { useApiQuery } from '../api/useApiQuery'
import { useApiPagedQuery } from '../api/useApiPagedQuery'
import { useAuth } from '../auth/authContextState'
import { QueryState } from '../shared/QueryState'
import { formatCurrency, formatDateTime, formatNumber } from '../shared/format'
import { createSupplierOpeningBalance } from './supplierWorkspaceApi'
import { SupplierTopbar } from './SupplierShell'
import { SupplierPaymentModal } from './SupplierPaymentModal'
import { SupplierPaymentsTable } from './SupplierPaymentsTable'

type DetailTab = 'ledger' | 'purchases' | 'payments'
type ReceivablePeriod = { start: string; end: string; label: string }

export function SupplierReceivablesPage() {
  const { payableAccountId } = useParams()
  const { requestContext, session } = useAuth()
  const [searchParams] = useSearchParams()
  if (searchParams.get('opening') === '1') return <SupplierOpeningBalancePage />
  return payableAccountId
    ? <SupplierReceivableDetail key={`${requestContext?.tenantSubdomain}:${session?.user.id}:${payableAccountId}`} payableAccountId={payableAccountId} />
    : <SupplierReceivableList />
}

function SupplierReceivableList() {
  const navigate = useNavigate()
  const [filter, setFilter] = useState<'all' | 'open' | 'settled' | 'advance'>('all')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [periodOpen, setPeriodOpen] = useState(false)
  const [period, setPeriod] = useState(() => currentMonthPeriod())
  const periodRange = periodDateRange(period)
  const query = useApiPagedQuery<SupplierPayableAccount>(periodRange
    ? `/api/v1/supplier-payables?from=${periodRange.from}&to=${periodRange.to}`
    : '/api/v1/supplier-payables')
  const accounts = useMemo(() => query.data ?? [], [query.data])
  const visible = useMemo(() => accounts.filter((account) => {
    if (filter === 'open' && account.currentReceivableAmount <= 0) return false
    if (filter === 'settled' && (account.currentReceivableAmount !== 0 || account.availableAdvanceAmount !== 0)) return false
    if (filter === 'advance' && account.availableAdvanceAmount <= 0) return false
    const needle = search.trim().toLocaleLowerCase('ko-KR')
    return !needle || [account.responsibleUserName, account.supplierName]
      .filter(Boolean)
      .some((value) => value?.toLocaleLowerCase('ko-KR').includes(needle))
  }), [accounts, filter, search])
  const pages = Math.max(1, Math.ceil(visible.length / pageSize))
  const currentPage = Math.min(page, pages)
  const shown = visible.slice((currentPage - 1) * pageSize, currentPage * pageSize)
  const reset = () => {
    setFilter('all')
    setSearch('')
    setPeriod(currentMonthPeriod())
    setPage(1)
  }
  const totals = accounts.reduce((result, account) => ({
    purchases: result.purchases + account.totalGrossPurchaseAmount,
    returns: result.returns + account.totalReturnAmount,
    payments: result.payments + account.totalPaymentAmount,
    current: result.current + account.currentReceivableAmount,
    advance: result.advance + account.availableAdvanceAmount,
  }), { purchases: 0, returns: 0, payments: 0, current: 0, advance: 0 })

  return <main className="supplier-page"><SupplierTopbar subtitle="본사 담당자별 매입 · 입금 · 현재 미수금" title="담당자별 미수금" /><div className="supplier-page-body">
    <section className="supplier-receivable-summary aggregate">
      <ReceivableMetric label="전체 담당자 총매입금액" note="차량입고 + 약국 직배송" value={totals.purchases} />
      <ReceivableMetric label="전체 담당자 총반품금액" note="반품 · 취소" prefix="−" tone="red" value={totals.returns} />
      <ReceivableMetric label="전체 수금액" note="수금액(입금받은 금액)" tone="green" value={totals.payments} />
      <ReceivableMetric label="전체 현재 미수금" note="초기미수금 포함" tone="red" value={totals.current} />
      <ReceivableMetric label="전체 사용가능 선수금" note="초과 수금분" tone="blue" value={totals.advance} />
    </section>
    <section className="supplier-toolbar supplier-receivable-toolbar"><div className="supplier-filter-chips">
      {([['all', '전체'], ['open', '미수 있음'], ['settled', '정산완료'], ['advance', '선수금']] as const).map(([value, label]) => <button className={filter === value ? 'active' : ''} key={value} onClick={() => { setFilter(value); setPage(1) }} type="button">{label}</button>)}
    </div><div className="supplier-search-row"><label><span>⌕</span><input aria-label="담당자 검색" onChange={(event) => { setSearch(event.target.value); setPage(1) }} placeholder="담당자명 검색" type="search" value={search} /></label><button className={period.label !== '이번 달' ? 'active' : ''} onClick={() => setPeriodOpen(true)} type="button">기간 · {period.label}</button><button onClick={reset} type="button">초기화</button><button className="supplier-primary small" onClick={() => navigate('/supplier-receivables?opening=1')} type="button">초기미수금 등록</button></div></section>
    <QueryState correlationId={query.correlationId} empty={!query.loading && visible.length === 0} emptyDescription={accounts.length ? '검색어나 잔액 필터를 초기화해 보세요.' : '출고완료 또는 초기미수금 등록 후 담당자 정산계정이 표시됩니다.'} emptyTitle={accounts.length ? '조건에 맞는 담당자가 없습니다' : '아직 담당자 정산계정이 없습니다'} error={query.error} loading={query.loading} onRetry={() => void query.reload()} />
    {!query.loading && visible.length > 0 && <section className="supplier-table-card"><div className="supplier-table-scroll"><table className="supplier-receivable-table"><thead><tr><th>담당자</th><th className="right">초기미수금</th><th className="right">누적 총매입</th><th className="right">누적 총반품</th><th className="right">누적 총수금</th><th className="right">현재 미수금</th><th className="right">사용가능 선수금</th><th>최근 수금일</th><th className="right">관리</th></tr></thead><tbody>{shown.map((account) => <tr key={account.id}>
      <td><strong>{account.responsibleUserName ?? '담당자 미지정'}</strong><BalanceLabel advance={account.availableAdvanceAmount} current={account.currentReceivableAmount} /></td>
      <td className="right tabular">{formatCurrency(account.openingBalanceAmount)}</td><td className="right tabular">{formatCurrency(account.totalGrossPurchaseAmount)}</td><td className="right tabular return-value">{account.totalReturnAmount ? `− ${formatCurrency(account.totalReturnAmount)}` : '—'}</td><td className="right tabular green">{account.totalPaymentAmount ? `− ${formatCurrency(account.totalPaymentAmount)}` : '—'}</td><td className="right tabular"><strong>{formatCurrency(account.currentReceivableAmount)}</strong></td><td className="right tabular blue">{account.availableAdvanceAmount > 0 ? formatCurrency(account.availableAdvanceAmount) : '—'}</td><td className="muted tabular">{account.latestPaymentAt ? formatDateTime(account.latestPaymentAt) : '—'}</td>
      <td className="right supplier-row-actions"><button className="supplier-secondary small" onClick={() => navigate(`/supplier-receivables/${account.id}`)} type="button">내역 보기</button>{account.openingBalanceAmount === 0 && <button className="supplier-secondary small" onClick={() => navigate(`/supplier-receivables?opening=1&user=${account.responsibleUserId}`)} type="button">초기미수금</button>}<button className="supplier-primary small" onClick={() => navigate(`/supplier-receivables/${account.id}?payment=1`)} type="button">수금 입력</button></td>
    </tr>)}</tbody></table></div><ReceivablePager currentPage={currentPage} onPage={setPage} onPageSize={(next) => { setPageSize(next); setPage(1) }} pageSize={pageSize} pages={pages} total={visible.length} /></section>}
    <p className="supplier-info-note">법적 채무자는 <b>소속 회사</b>이며 담당자별 금액은 운영 정산 구분입니다. 현재 미수금은 <b>초기미수금 + 차량입고·약국 직배송 순매입금액 − 총수금</b>을 합산한 잔액입니다.</p>
  </div>{periodOpen && <ReceivablePeriodModal initial={period} onClose={() => setPeriodOpen(false)} onSave={(next) => { setPeriod(next); setPage(1); setPeriodOpen(false) }} />}</main>
}

function SupplierOpeningBalancePage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const { requestContext } = useAuth()
  const usersQuery = useApiQuery<SupplierPayableResponsibleUser[]>('/api/v1/supplier-payables/responsible-users')
  const accountsQuery = useApiPagedQuery<SupplierPayableAccount>('/api/v1/supplier-payables')
  const [responsibleUserId, setResponsibleUserId] = useState(() => searchParams.get('user') ?? '')
  const [effectiveBusinessDate, setEffectiveBusinessDate] = useState(() => `${monthKey(new Date())}-01`)
  const [amount, setAmount] = useState(0)
  const [remark, setRemark] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const users = useMemo(() => usersQuery.data ?? [], [usersQuery.data])
  const accounts = useMemo(() => accountsQuery.data ?? [], [accountsQuery.data])
  const selectedUser = users.find((user) => user.id === responsibleUserId) ?? null
  const duplicate = Boolean(selectedUser?.openingBalanceRegistered)
  const canSave = Boolean(requestContext && responsibleUserId && effectiveBusinessDate && amount > 0 && remark.trim() && !duplicate && !saving)
  const registered = users.filter((user) => user.openingBalanceRegistered)

  const save = async () => {
    if (!requestContext || !canSave) return
    setSaving(true)
    setError(null)
    setSuccess(null)
    try {
      await createSupplierOpeningBalance(requestContext, {
        responsibleUserId,
        effectiveBusinessDate,
        amount,
        remark: remark.trim(),
        idempotencyKey: crypto.randomUUID(),
      })
      await Promise.all([usersQuery.reload(), accountsQuery.reload()])
      setSuccess(`${selectedUser?.name ?? '담당자'} 초기미수금이 담당자 총잔액에 반영되었습니다.`)
      setResponsibleUserId('')
      setAmount(0)
      setRemark('')
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : '초기미수금을 등록하지 못했습니다.')
    } finally {
      setSaving(false)
    }
  }

  return <main className="supplier-page"><SupplierTopbar back onBack={() => navigate('/supplier-receivables')} subtitle="시스템 도입 이전 잔액 등록" title="담당자별 초기미수금" /><div className="supplier-page-body supplier-opening-balance-page">
    <QueryState correlationId={usersQuery.correlationId ?? accountsQuery.correlationId} error={usersQuery.error ?? accountsQuery.error} loading={usersQuery.loading || accountsQuery.loading} onRetry={() => { void usersQuery.reload(); void accountsQuery.reload() }} />
    {!usersQuery.loading && !accountsQuery.loading && <>
      <section className="supplier-card supplier-opening-form"><header><strong>담당자별 초기미수금 등록</strong><span>시스템 도입 이전에 발생한 잔액을 담당자 정산계정의 시작점으로 등록합니다.</span></header>
        <div className="supplier-opening-fields"><label>담당자 <b>필수</b><select aria-label="담당자" onChange={(event) => { setResponsibleUserId(event.target.value); setError(null); setSuccess(null) }} value={responsibleUserId}><option value="">담당자를 선택하세요</option>{users.map((user) => <option disabled={user.openingBalanceRegistered} key={user.id} value={user.id}>{user.name}{user.openingBalanceRegistered ? ' · 등록 완료' : ''}</option>)}</select></label><label>기준일 <b>필수</b><input aria-label="기준일" onChange={(event) => setEffectiveBusinessDate(event.target.value)} type="date" value={effectiveBusinessDate} /></label><label>초기미수금액 <b>필수</b><input aria-label="초기미수금액" min="1" onChange={(event) => setAmount(Math.max(0, Number(event.target.value)))} placeholder="0" step="1000" type="number" value={amount || ''} /></label></div>
        <label className="supplier-opening-remark">remark <b>필수</b><textarea aria-label="초기미수금 remark" onChange={(event) => setRemark(event.target.value)} placeholder="등록 사유를 입력하세요" rows={2} value={remark} /></label>
        {duplicate && <p className="supplier-opening-message error">{selectedUser?.name} 담당자의 유효한 초기미수금이 이미 등록되어 있습니다. 기존 등록건은 본사 관리자만 정정할 수 있습니다.</p>}
        {error && <p className="supplier-opening-message error">{error}</p>}
        {success && <p className="supplier-opening-message success">{success}</p>}
        <footer><button className="supplier-secondary" onClick={() => navigate('/supplier-receivables')} type="button">취소</button><button className="supplier-primary" disabled={!canSave} onClick={() => void save()} type="button">{saving ? '등록 중…' : '초기미수금 등록'}</button></footer>
      </section>
      <section className="supplier-card supplier-opening-list"><strong>등록된 초기미수금</strong>{registered.length === 0 ? <p className="supplier-opening-empty">등록된 초기미수금이 없습니다.</p> : <div className="supplier-table-scroll"><table><thead><tr><th>담당자</th><th>기준일</th><th className="right">초기미수금액</th><th>remark</th><th>상태</th></tr></thead><tbody>{registered.map((user) => {
        const account = accounts.find((item) => item.responsibleUserId === user.id)
        return <tr key={user.id}><td><strong>{user.name}</strong></td><td className="muted tabular">{user.openingBalanceEffectiveBusinessDate ?? '—'}</td><td className="right tabular"><strong>{formatCurrency(user.openingBalanceAmount ?? account?.openingBalanceAmount ?? 0)}</strong></td><td className="muted">{user.openingBalanceRemark ?? '—'}</td><td><span className="supplier-opening-valid">유효</span></td></tr>
      })}</tbody></table></div>}</section>
      <p className="supplier-warning-note">담당자별로 <b>유효한 초기미수금은 한 건만</b> 허용됩니다. 이미 등록된 담당자를 다시 선택하면 저장이 차단되고 기존 등록건을 안내합니다.</p>
      <p className="supplier-info-note">등록 후 초기미수금은 <b>담당자별 집계와 running ledger에 즉시 반영</b>됩니다. 초기미수금은 담당자 총잔액의 시작점이며 개별 수금 배분 대상이 아닙니다. 매입처 사용자는 직접 수정·삭제할 수 없고, 금액이나 기준일이 잘못된 경우 <b>본사 관리자 정정</b>이 필요합니다.</p>
    </>}
  </div></main>
}

function ReceivablePeriodModal({ initial, onClose, onSave }: { initial: ReceivablePeriod; onClose: () => void; onSave: (period: ReceivablePeriod) => void }) {
  const months = recentMonthKeys(18)
  const current = months[0]
  const [start, setStart] = useState(initial.start || months.at(-1)!)
  const [end, setEnd] = useState(initial.end || current)
  const [allTime, setAllTime] = useState(!initial.start && !initial.end)
  const [quickLabel, setQuickLabel] = useState(['이번 달', '지난 3개월', '올해', '전체 기간'].includes(initial.label) ? initial.label : '')
  const invalid = !allTime && start > end
  const choose = (months: number | null, label: string) => {
    setQuickLabel(label)
    if (months === null) {
      setStart(recentMonthKeys(18).at(-1)!)
      setEnd(current)
      setAllTime(true)
      return
    }
    const now = new Date()
    const first = new Date(now.getFullYear(), now.getMonth() - months + 1, 1)
    setStart(monthKey(first))
    setEnd(monthKey(now))
    setAllTime(false)
  }
  const chooseMonth = (kind: 'start' | 'end', value: string) => {
    if (kind === 'start') setStart(value)
    else setEnd(value)
    setAllTime(false)
    setQuickLabel('')
  }
  const monthColumn = (title: string, kind: 'start' | 'end', selected: string) => <div><strong>{title}</strong><div className="supplier-period-month-list">{months.map((value) => <button aria-pressed={value === selected && !allTime} className={value === selected && !allTime ? 'active' : ''} key={value} onClick={() => chooseMonth(kind, value)} type="button"><span>{value.replace('-', '.')}</span>{value === current && <small>현재</small>}</button>)}</div></div>
  const apply = () => onSave(allTime
    ? { start: '', end: '', label: '전체 기간' }
    : { start, end, label: quickLabel || `${start.replace('-', '.')}–${end.replace('-', '.')}` })
  return <div className="supplier-modal-backdrop"><section className="supplier-modal supplier-period-modal"><header><div><strong>조회 기간 선택</strong><span>월 단위 시작–종료 · 기간 총매입·총반품·총수금 집계 범위가 바뀝니다.</span></div><button aria-label="기간 선택 닫기" onClick={onClose} type="button">×</button></header><div className="supplier-period-quick"><button className={quickLabel === '이번 달' ? 'active' : ''} onClick={() => choose(1, '이번 달')} type="button">이번 달</button><button className={quickLabel === '지난 3개월' ? 'active' : ''} onClick={() => choose(3, '지난 3개월')} type="button">지난 3개월</button><button className={quickLabel === '올해' ? 'active' : ''} onClick={() => { const now = new Date(); setStart(`${now.getFullYear()}-01`); setEnd(monthKey(now)); setAllTime(false); setQuickLabel('올해') }} type="button">올해</button><button className={quickLabel === '전체 기간' ? 'active' : ''} onClick={() => choose(null, '전체 기간')} type="button">전체 기간</button></div><div className="supplier-period-month-columns">{monthColumn('시작 월', 'start', start)}{monthColumn('종료 월', 'end', end)}</div><p className={invalid ? 'supplier-period-selection invalid' : 'supplier-period-selection'}>{invalid ? '시작 월이 종료 월보다 늦습니다. 다시 선택해 주세요.' : allTime ? '선택 기간 · 전체 기간' : <>선택 기간 · <b>{start.replace('-', '.')} – {end.replace('-', '.')}</b></>}</p><footer><button className="supplier-secondary" onClick={onClose} type="button">취소</button><button className="supplier-primary" disabled={invalid} onClick={apply} type="button">이 기간으로 조회</button></footer></section></div>
}

function ReceivablePager({ currentPage, onPage, onPageSize, pageSize, pages, total }: { currentPage: number; onPage: (page: number) => void; onPageSize: (size: number) => void; pageSize: number; pages: number; total: number }) {
  const first = total ? (currentPage - 1) * pageSize + 1 : 0
  const last = Math.min(total, currentPage * pageSize)
  return <div className="supplier-receivable-pager"><span>총 {formatNumber(total)}명 · {formatNumber(first)}–{formatNumber(last)}</span><div className="supplier-page-size">{[10, 20, 50].map((size) => <button className={pageSize === size ? 'active' : ''} key={size} onClick={() => onPageSize(size)} type="button">{size}개</button>)}</div><nav aria-label="담당자 미수금 페이지"><button disabled={currentPage <= 1} onClick={() => onPage(currentPage - 1)} type="button">‹</button>{Array.from({ length: pages }, (_, index) => index + 1).map((page) => <button aria-current={currentPage === page ? 'page' : undefined} className={currentPage === page ? 'active' : ''} key={page} onClick={() => onPage(page)} type="button">{page}</button>)}<button disabled={currentPage >= pages} onClick={() => onPage(currentPage + 1)} type="button">›</button></nav></div>
}

function SupplierReceivableDetail({ payableAccountId }: { payableAccountId: string }) {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const { requestContext, session } = useAuth()
  const accountsQuery = useApiPagedQuery<SupplierPayableAccount>('/api/v1/supplier-payables')
  const ledgerQuery = useApiPagedQuery<SupplierPayableLedgerEntry>(`/api/v1/supplier-payables/${encodeURIComponent(payableAccountId)}/ledger`)
  const paymentsQuery = useApiPagedQuery<SupplierPayment>(`/api/v1/supplier-payables/${encodeURIComponent(payableAccountId)}/payments`)
  const [tab, setTab] = useState<DetailTab>(() => searchParams.get('tab') === 'payments' ? 'payments' : 'ledger')
  const [paymentOpen, setPaymentOpen] = useState(() => searchParams.get('payment') === '1')
  const [paymentAccount, setPaymentAccount] = useState<SupplierPayableAccount | null>(null)
  const account = accountsQuery.data?.find((item) => item.id === payableAccountId) ?? null
  const ledger = useMemo(() => ledgerQuery.data ?? [], [ledgerQuery.data])
  const payments = useMemo(() => paymentsQuery.data ?? [], [paymentsQuery.data])
  useEffect(() => { if (paymentOpen && account && !paymentAccount) setPaymentAccount(account) }, [paymentOpen, account, paymentAccount])

  return <main className="supplier-page"><SupplierTopbar back onBack={() => navigate('/supplier-receivables')} subtitle={`${session?.tenant.name ?? '소속 회사'} · 담당자별 미수금`} title={account?.responsibleUserName ?? '담당자 미수금'} /><div className="supplier-page-body supplier-detail-stack">
    <QueryState error={accountsQuery.error ?? ledgerQuery.error ?? paymentsQuery.error} loading={accountsQuery.loading || ledgerQuery.loading || paymentsQuery.loading} onRetry={() => { void accountsQuery.reload(); void ledgerQuery.reload(); void paymentsQuery.reload() }} />
    {account && <><section className="supplier-receivable-detail-summary aggregate"><div><span>초기미수금</span><strong>{formatCurrency(account.openingBalanceAmount)}</strong></div><div><span>기간 총매입</span><strong>{formatCurrency(account.totalGrossPurchaseAmount)}</strong></div><div><span>기간 총반품</span><strong className="return-value">− {formatCurrency(account.totalReturnAmount)}</strong></div><div><span>기간 총수금</span><strong className="green">− {formatCurrency(account.totalPaymentAmount)}</strong></div><div><span>현재 미수금</span><strong>{formatCurrency(account.currentReceivableAmount)}</strong></div><div><span>사용가능 선수금</span><strong className="blue">{formatCurrency(account.availableAdvanceAmount)}</strong></div><button className="supplier-primary" onClick={() => { setPaymentAccount(account); setPaymentOpen(true) }} type="button">수금 입력</button></section>
      <nav className="supplier-detail-tabs">{([['ledger', '전체 원장'], ['purchases', '매입·반품 내역'], ['payments', '수금내역']] as const).map(([value, label]) => <button className={tab === value ? 'active' : ''} key={value} onClick={() => setTab(value)} type="button">{label}</button>)}</nav>
      {tab === 'payments' ? <SupplierPaymentsTable payments={payments} receiptPath={id => `/supplier-receivables/${encodeURIComponent(payableAccountId)}/payments/${encodeURIComponent(id)}`} /> : <ReceivableDetailTable ledger={ledger} tab={tab} />}
      <p className="supplier-info-note">원장은 시간순으로 총잔액 변화를 보여 줍니다. 거래별 원 미수금·누적 적용액·부분입금·완납상태와 수금 배분순서는 표시하지 않습니다.</p>
    </>}
  </div>{paymentOpen && paymentAccount && requestContext && <SupplierPaymentModal account={account ?? paymentAccount} accountLoading={accountsQuery.loading} accountReadError={accountsQuery.error} onClose={() => { setPaymentOpen(false); setPaymentAccount(null) }} onSaved={async () => { await Promise.all([ledgerQuery.reload(), paymentsQuery.reload(), accountsQuery.reload()]) }} onViewPayments={() => { setPaymentOpen(false); setPaymentAccount(null); setTab('payments') }} />}</main>
}

function ReceivableDetailTable({ ledger, tab }: { ledger: SupplierPayableLedgerEntry[]; tab: DetailTab }) {
  const rows = tab === 'purchases' ? ledger.filter((entry) => entry.entryType === 'purchase') : ledger
  return <section className="supplier-table-card"><div className="supplier-table-scroll"><table><thead><tr><th>일자 · 순번</th><th>구분 · 참조</th><th className="right">증가금액</th><th className="right">감소금액</th>{tab === 'purchases' && <><th className="right">총 매입금액</th><th className="right">총 반품금액</th></>}<th className="right">거래 후 담당자 총잔액</th><th>메모</th></tr></thead><tbody>{rows.map((entry) => <tr key={entry.id}><td><strong>{entry.effectiveBusinessDate}</strong><small>#{entry.ledgerSequenceNo}</small></td><td><LedgerBadge channel={entry.sourcePurchaseChannel} type={entry.entryType} /><small>{entry.sourcePurchaseTransactionNo ?? (entry.sourceSupplierPaymentId ? entry.sourceSupplierPaymentId.slice(0, 12) : '개시 잔액 이관')}</small></td><td className="right tabular">{entry.amountDelta > 0 ? `+ ${formatCurrency(entry.amountDelta)}` : '—'}</td><td className="right tabular green">{entry.amountDelta < 0 ? `− ${formatCurrency(Math.abs(entry.amountDelta))}` : '—'}</td>{tab === 'purchases' && <><td className="right tabular">{formatCurrency(entry.grossPurchaseAmount)}</td><td className="right tabular return-value">{entry.returnAmount ? `− ${formatCurrency(entry.returnAmount)}` : '—'}</td></>}<td className="right tabular"><strong>{entry.balanceAfter > 0 ? formatCurrency(entry.balanceAfter) : formatCurrency(0)}</strong>{entry.balanceAfter < 0 && <small className="blue">선수금 {formatCurrency(Math.abs(entry.balanceAfter))}</small>}</td><td>{entry.remark ?? '—'}</td></tr>)}</tbody></table></div></section>
}

function ReceivableMetric({ label, note, prefix = '', tone = '', value }: { label: string; note: string; prefix?: string; tone?: string; value: number }) { return <div className={tone}><span>{label}</span><strong>{prefix ? `${prefix} ` : ''}{formatCurrency(value)}</strong><small>{note}</small></div> }
function BalanceLabel({ advance, current }: { advance: number; current: number }) { const label = current > 0 ? '미수 있음' : advance > 0 ? '선수금' : '정산완료'; return <small className={`supplier-balance-label ${current > 0 ? 'open' : advance > 0 ? 'advance' : 'settled'}`}>{label}</small> }
function LedgerBadge({ channel, type }: { channel: string | null; type: string }) { const label = type === 'purchase' ? channel === 'courier_direct' ? '약국 직배송 매입' : channel === 'car_receipt' ? '차량입고 매입·반품' : '매입·반품' : type === 'opening_balance' ? '초기미수금' : type === 'payment' ? '수금' : type.replaceAll('_', ' '); return <span className={`supplier-ledger-badge ${type}`}>{label}</span> }
function monthKey(date: Date) { return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}` }
function currentMonthPeriod(): ReceivablePeriod { const current = monthKey(new Date()); return { start: current, end: current, label: '이번 달' } }
function recentMonthKeys(count: number) { const now = new Date(); return Array.from({ length: count }, (_, index) => monthKey(new Date(now.getFullYear(), now.getMonth() - index, 1))) }
function periodDateRange(period: ReceivablePeriod): { from: string; to: string } | null {
  if (!period.start || !period.end) return null
  const [endYear, endMonth] = period.end.split('-').map(Number)
  const endDay = new Date(endYear, endMonth, 0).getDate()
  return { from: `${period.start}-01`, to: `${period.end}-${String(endDay).padStart(2, '0')}` }
}
