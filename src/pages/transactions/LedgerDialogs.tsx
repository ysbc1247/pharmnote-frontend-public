import { useRef, useState, type FormEvent, type RefObject } from 'react'
import { Link } from 'react-router-dom'
import { api, ApiError } from '../../api/client'
import type { CreatePaymentRequest, ReversePaymentRequest, TransactionLedgerDetail, TransactionLedgerOptions } from '../../api/generated'
import { useApiQuery } from '../../api/useApiQuery'
import { useAuth } from '../../auth/authContextState'
import { QueryState } from '../../shared/QueryState'
import { useDialogFocus } from '../../shared/useDialogFocus'
import { useScopedOperation } from '../../shared/useScopedOperation'
import { CompositionSearchInput } from '../../shared/CompositionSearchInput'
import { Choice } from './LedgerFilters'
import { ledgerLabel, money } from './ledgerDisplay'

export function PaymentDialog({ accountId: initialAccount, command, onDismiss, onSaved }: { accountId: string; command: RefObject<CreatePaymentRequest | null>; onDismiss: () => void; onSaved: () => Promise<void> }) {
  const { requestContext } = useAuth()
  const [accountId, setAccountId] = useState(command.current?.accountId ?? initialAccount)
  const [search, setSearch] = useState('')
  const accounts = useApiQuery<TransactionLedgerOptions>(`/api/v1/transaction-ledger/options?search=${encodeURIComponent(search)}`)
  const [amount, setAmount] = useState(command.current?.amount?.toString() ?? '')
  const [method, setMethod] = useState(command.current?.paymentMethod ?? 'bank_transfer')
  const [reference, setReference] = useState(command.current?.reference ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [uncertain, setUncertain] = useState(command.current != null)
  const operation = useScopedOperation(requestContext?.accessToken ?? '')
  const focus = useDialogFocus<HTMLDivElement>({ onDismiss, busy })
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!requestContext || !accountId || !Number.isSafeInteger(Number(amount)) || Number(amount) <= 0) return
    const op = operation.begin(); if (!op) return
    setBusy(true); setError(null)
    command.current ??= { accountId, amount: Number(amount), paymentMethod: method, reference: reference.trim() || null, paidAt: new Date().toISOString(), idempotencyKey: crypto.randomUUID(), salesTransactionId: null }
    try {
      await api.post('/api/v1/payments', requestContext, command.current)
      if (!op.isCurrent()) return
      command.current = null
      onDismiss()
      await onSaved()
    } catch (caught) {
      if (op.isCurrent()) {
        const rejected = caught instanceof ApiError && caught.status < 500 && caught.status !== 408
        if (rejected) command.current = null
        setError(caught instanceof Error ? caught.message : '수금 내역을 저장하지 못했습니다.'); setUncertain(!rejected)
      }
    } finally { op.finish(); if (op.isCurrent()) setBusy(false) }
  }
  return <div className="modal-backdrop ledger-overlay"><div className="modal-card ledger-dialog" role="dialog" aria-modal="true" aria-label="수금 등록" {...focus}>
    <div className="ledger-dialog-heading"><h2>수금 등록</h2><button className="secondary-button" type="button" onClick={onDismiss} disabled={busy}>닫기</button></div>
    <form className="compact-form" onSubmit={submit}><fieldset disabled={busy || uncertain}>
      <label>수금할 약국<CompositionSearchInput value={search} onCommit={setSearch} label="수금 약국 검색" placeholder="약국명 또는 코드" /><Choice label="수금 약국 선택" value={accountId} options={accounts.data?.accounts} onChange={setAccountId} required /></label>
      <label>수금 방법<select value={method} onChange={e => setMethod(e.target.value)}><option value="bank_transfer">계좌 이체</option><option value="cash">현금</option><option value="card">카드</option><option value="other">기타</option></select></label>
      <label>수금 금액<input type="number" min="1" step="1" required value={amount} onChange={e => setAmount(e.target.value)} /></label>
      <label>참조<input value={reference} onChange={e => setReference(e.target.value)} placeholder="입금자명 또는 메모" /></label>
    </fieldset><p className="muted">받아야 할 금액보다 많이 입금되면 남은 금액은 예수금으로 표시합니다.</p>
      {accounts.error && <p role="alert">약국 목록을 불러오지 못했습니다. <button type="button" onClick={() => void accounts.reload()}>다시 시도</button></p>}
      {error && <p className="form-error" role="alert">{error}</p>}{uncertain && <p>저장 결과를 확인하지 못했습니다. 같은 내용으로 다시 시도할 수 있습니다.</p>}
      <button className="primary-button" type="submit" disabled={busy || !accountId}>{busy ? '기록 중…' : uncertain ? '같은 수금 다시 시도' : '수금 확정'}</button>
    </form></div></div>
}

export function LedgerDetailDialog({ selected, onSelect, onDismiss, onSaved }: {
  selected: { kind: string; id: string }; onSelect: (value: { kind: string; id: string }) => void; onDismiss: () => void; onSaved: () => Promise<void>
}) {
  const { requestContext } = useAuth()
  const detail = useApiQuery<TransactionLedgerDetail>(`/api/v1/transaction-ledger/${selected.kind}/${selected.id}`)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const command = useRef<ReversePaymentRequest | null>(null)
  const [uncertain, setUncertain] = useState(false)
  const operation = useScopedOperation(`${requestContext?.accessToken}:${selected.kind}:${selected.id}`)
  const focus = useDialogFocus<HTMLDivElement>({ onDismiss, busy })
  const row = detail.data?.transaction
  async function reverse() {
    if (!requestContext || !row?.canReverse || !reason.trim()) return
    const op = operation.begin(); if (!op) return
    setBusy(true); setError(null)
    command.current ??= { reason: reason.trim(), idempotencyKey: crypto.randomUUID() }
    try {
      await api.post(`/api/v1/${row.kind === 'payment' ? 'payments' : 'sales-transactions'}/${row.id}/reversal`, requestContext, command.current)
      if (!op.isCurrent()) return
      command.current = null; onDismiss(); await onSaved()
    } catch (caught) { if (op.isCurrent()) { setError(caught instanceof Error ? caught.message : '취소 거래를 기록하지 못했습니다.'); setUncertain(true) } }
    finally { op.finish(); if (op.isCurrent()) setBusy(false) }
  }
  return <div className="modal-backdrop ledger-overlay"><div className="modal-card ledger-dialog" role="dialog" aria-modal="true" aria-label="거래 상세" {...focus}>
    <div className="ledger-dialog-heading"><h2>거래 상세</h2><button className="secondary-button" type="button" onClick={onDismiss} disabled={busy}>닫기</button></div>
    <QueryState loading={detail.loading} error={detail.error} correlationId={detail.correlationId} onRetry={() => void detail.reload()} />
    {!detail.loading && !detail.error && row && <>
      <h3>기본정보</h3><dl className="ledger-detail-facts"><dt>거래번호</dt><dd>{row.number || '번호 미등록'}</dd><dt>거래일</dt><dd>{row.businessDate}</dd><dt>거래처</dt><dd>{row.accountName || '연결 약국 없음'} {row.accountCode}</dd><dt>거래 당시 담당자</dt><dd>{row.ownerName || '회사/공통'}</dd><dt>현재 약국 담당자</dt><dd>{row.currentOwnerName || '해당 없음'}</dd><dt>유형</dt><dd>{ledgerLabel(row.transactionType)}</dd><dt>수금 방법</dt><dd>{ledgerLabel(row.paymentMethod)}</dd><dt>메모</dt><dd>{row.memo || '기록 없음'}</dd>
        {row.kind === 'purchase' ? <><dt>매입처</dt><dd>{row.supplierName} {row.supplierCode}</dd><dt>입고처</dt><dd>{row.locationName || '약국 직송 / 입고처 없음'}</dd><dt>발주·요청번호</dt><dd>{row.requestNumber || '연결 문서 없음'}</dd><dt>순매입액</dt><dd>{money(row.netPurchaseAmount)}</dd></> : <><dt>거래 후 잔액</dt><dd>{money(row.balanceAfter)}{(row.balanceAfter ?? 0) < 0 && ' (예수금)'}</dd></>}
      </dl>
      <section className="ledger-detail-summary" aria-label="거래 금액 요약"><h3>금액 요약</h3><dl>{row.kind === 'purchase' ? <><dt>매입액</dt><dd>{money(row.purchaseAmount)}</dd><dt>반품액</dt><dd>{money(row.purchaseReturnAmount)}</dd><dt>순매입액</dt><dd>{money(row.netPurchaseAmount)}</dd></> : <><dt>판매액</dt><dd>{money(row.saleAmount)}</dd><dt>반품액</dt><dd>{money(row.returnAmount)}</dd><dt>수금액</dt><dd>{money(row.paymentAmount)}</dd><dt>취소·조정 증감</dt><dd>{money(row.adjustmentAmount)}</dd></>}</dl></section>
      <h3>상품명세</h3>
      {Boolean(detail.data?.lines?.length) && <div className="ledger-table-scroll" tabIndex={0} role="region" aria-label="상세 상품명세 가로 스크롤"><table className="ledger-detail-table"><colgroup><col className="ledger-detail-product-column" /><col /><col /><col /><col /></colgroup><thead><tr><th>상품·규격</th><th className="centered">유형</th><th className="numeric">수량</th><th className="numeric">단가</th><th className="numeric">금액</th></tr></thead><tbody>{detail.data?.lines?.map((line, index) => <tr key={index}><td>{line.productName}<small>{line.variantName}</small></td><td className="centered">{ledgerLabel(line.action)}</td><td className="numeric">{line.quantity}{line.bonusQuantity ? ` (+${line.bonusQuantity} 덤)` : ''}</td><td className="numeric">{line.unitPrice == null ? '—' : line.unitPrice.toLocaleString('ko-KR', { maximumFractionDigits: 4 })}</td><td className="numeric">{money(line.amount)}</td></tr>)}</tbody></table></div>}
      {!detail.data?.lines?.length && <p className="muted">기록된 상품 명세가 없습니다.</p>}
      <h3>연결 거래·문서</h3><div className="button-row">{detail.data?.links?.map(link => {
        const label = `${ledgerLabel(link.kind)} · ${link.number || '번호 미등록'}`
        const key = `${link.kind}:${link.id}`
        if (link.kind === 'courier' || link.kind === 'purchase_request') return <Link key={key} className="secondary-button" target="_blank" rel="noopener noreferrer" to={`/${link.kind === 'courier' ? 'courier' : 'purchase-requests'}/${link.id}`}>{label}</Link>
        if (link.kind === 'visit') return <span key={key}>방문 기록 연결됨 (방문 앱에서 확인)</span>
        return <button key={key} type="button" className="secondary-button" disabled={busy} onClick={() => { if (link.kind && link.id) onSelect({ kind: link.kind, id: link.id }) }}>{label}</button>
      })}</div>
      {!detail.data?.links?.length && <p className="muted">연결된 원거래·취소·수금 내역이 없습니다.</p>}
      {row.canReverse && <section className="compact-form ledger-correction"><h3>거래 바로잡기</h3><p>원래 기록을 보존하고 반대 금액의 취소 거래를 남깁니다.</p><label>취소 사유<textarea value={reason} onChange={e => setReason(e.target.value)} disabled={busy || uncertain} /></label>{error && <p role="alert" className="form-error">{error}</p>}<button type="button" className="danger-button" disabled={busy || !reason.trim()} onClick={() => void reverse()}>{busy ? '기록 중…' : uncertain ? '같은 취소 다시 시도' : '취소 거래 기록'}</button></section>}
    </>}
  </div></div>
}
