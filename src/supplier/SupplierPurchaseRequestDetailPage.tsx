import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ApiError } from '../api/client'
import type { PurchaseRequest, PurchaseRequestLine, ReturnPurchaseRequestInput } from '../api/types'
import { useApiQuery } from '../api/useApiQuery'
import { useAuth } from '../auth/authContextState'
import {
  adjustPurchaseRequestPrice,
  completePurchaseRequestShipment,
  returnPurchaseRequest,
  startPurchaseRequestSupplierReview,
} from '../purchase/purchaseRequestApi'
import { QueryState } from '../shared/QueryState'
import { useDialogFocus } from '../shared/useDialogFocus'
import { formatCurrency, formatDateTime, formatNumber } from '../shared/format'
import { formatPurchaseUnitPrice, purchaseReturnReasonLabel } from '../purchase/purchaseFormatting'
import { SupplierPriceModal } from './SupplierPriceModal'
import { SupplierTopbar } from './SupplierShell'
import { PurchaseRequestHistoryPanel } from '../purchase/PurchaseRequestHistoryPanel'

export function SupplierPurchaseRequestDetailPage() {
  const { requestId } = useParams()
  const { session } = useAuth()
  return <SupplierPurchaseRequestWorkspace key={`${session?.tenant.id}:${session?.user.id}:${requestId}`} requestId={requestId} />
}

function SupplierPurchaseRequestWorkspace({ requestId }: { requestId: string | undefined }) {
  const navigate = useNavigate()
  const { requestContext, session } = useAuth()
  const query = useApiQuery<PurchaseRequest>(requestId ? `/api/v1/purchase-requests/${encodeURIComponent(requestId)}` : null)
  const [request, setRequest] = useState<PurchaseRequest | null>(null)
  const [page, setPage] = useState(0)
  const [size, setSize] = useState(10)
  const [priceLine, setPriceLine] = useState<PurchaseRequestLine | null>(null)
  const [returnOpen, setReturnOpen] = useState(false)
  const [completeOpen, setCompleteOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [correlationId, setCorrelationId] = useState<string | null>(null)
  const renderedContext = useRef(requestContext)
  renderedContext.current = requestContext
  const lifetime = useRef({ active: true, pending: false })
  const retry = useRef({ fingerprint: '', key: '' })
  useEffect(() => {
    const current = { active: true, pending: false }; lifetime.current = current
    setBusy(false)
    return () => { current.active = false }
  }, [requestContext])

  useEffect(() => setRequest(query.data), [query.data])
  const lines = useMemo(() => request?.lines.slice(page * size, page * size + size) ?? [], [page, request?.lines, size])
  const pages = Math.max(1, Math.ceil((request?.lines.length ?? 0) / size))
  useEffect(() => { if (page >= pages) setPage(pages - 1) }, [page, pages])

  const mutate = async (command: unknown, work: (key: string) => Promise<PurchaseRequest>, success: string) => {
    const current = lifetime.current
    const isCurrent = () => current.active && lifetime.current === current && renderedContext.current === requestContext
    if (!requestContext || !isCurrent() || current.pending) return false
    current.pending = true
    const fingerprint = JSON.stringify(command)
    if (retry.current.fingerprint !== fingerprint) retry.current = { fingerprint, key: crypto.randomUUID() }
    setBusy(true); setError(null); setCorrelationId(null); setMessage(null)
    try {
      const result = await work(retry.current.key)
      if (!isCurrent()) return false
      setRequest(result)
      retry.current = { fingerprint: '', key: '' }
      setMessage(success)
      return true
    } catch (caught) {
      if (!isCurrent()) return false
      setError(caught instanceof ApiError ? caught.message : '요청을 처리하지 못했습니다.')
      setCorrelationId(caught instanceof ApiError ? caught.correlationId ?? null : null)
      return false
    } finally {
      current.pending = false
      if (isCurrent()) setBusy(false)
    }
  }

  if (!request && (query.loading || query.error)) return <main className="supplier-page"><SupplierTopbar back onBack={() => navigate('/purchase-requests')} title="출고요청 상세" /><div className="supplier-page-body"><QueryState correlationId={query.correlationId} error={query.error} loading={query.loading} onRetry={() => void query.reload()} /></div></main>
  if (!request || !requestContext || !session) return null

  const purchaseLines = request.lines.filter((line) => line.lineAction === 'purchase')
  const returnLines = request.lines.filter((line) => line.lineAction === 'return')
  const purchaseQuantity = purchaseLines.reduce((sum, line) => sum + line.chargeableBaseQuantity, 0)
  const returnQuantity = returnLines.reduce((sum, line) => sum + line.chargeableBaseQuantity, 0)
  const grossAmount = request.supplierFinalGrossPurchaseAmount ?? request.requestedGrossPurchaseAmount
  const returnAmount = request.supplierFinalReturnAmount ?? request.requestedReturnAmount
  const currentAmount = request.confirmedTotalAmount ?? request.requestedTotalAmount
  const netStockQuantity = request.netVehicleStockChangeBaseQuantity
  const appliedAdjustments = request.priceAdjustments.filter((adjustment) => adjustment.appliedToRequest)
  const review = async () => {
    await mutate(['review', request.id, request.versionToken], async key => (await startPurchaseRequestSupplierReview(requestContext, request.id, { versionToken: request.versionToken, idempotencyKey: key })).data, '확인을 시작했습니다.')
  }
  const complete = async () => {
    const ok = await mutate(['complete', request.id, request.versionToken], async key => (await completePurchaseRequestShipment(requestContext, request.id, { versionToken: request.versionToken, idempotencyKey: key })).data, '출고와 차량 입고가 모두 반영되었습니다.')
    if (ok) setCompleteOpen(false)
  }

  return (
    <main className="supplier-page">
      <SupplierTopbar back onBack={() => navigate('/purchase-requests')} status={request.status} subtitle={`${request.requesterName ?? '담당자'} · ${formatDateTime(request.lastSubmittedAt ?? request.submittedAt)} 요청 · ${request.lines.length}개 라인`} title={request.requestNo} />
      <div className="supplier-page-body supplier-detail-stack">
        {request.status === 'submitted' ? (
          <section className="supplier-action-bar"><div><strong>아직 확인을 시작하지 않았습니다</strong><span>확인을 시작하면 담당자는 이 요청을 회수할 수 없습니다.</span></div><button className="supplier-primary" disabled={busy} onClick={() => void review()} type="button">확인 시작</button></section>
        ) : request.status === 'supplier_reviewing' ? (
          <section className="supplier-action-bar"><div><strong>확인 중</strong><span>전량 출고와 전체 반품 인수를 함께 확인합니다. 제품·수량은 읽기전용입니다.</span></div><button className="supplier-secondary" onClick={() => navigate(`/purchase-requests/${request.id}/statement?copy=storage`)} type="button">거래처 보관용 미리보기</button><button className="supplier-secondary" onClick={() => navigate(`/purchase-requests/${request.id}/statement?copy=shipping`)} type="button">출고용 미리보기</button><button className="supplier-danger-outline" disabled={busy} onClick={() => { setError(null); setReturnOpen(true) }} type="button">요청 반송</button><button className="supplier-primary" disabled={busy || currentAmount < 0} onClick={() => { setError(null); setCompleteOpen(true) }} type="button">출고완료</button></section>
        ) : request.status === 'completed' ? (
          <section className="supplier-complete-banner"><span>✓</span><div><strong>출고완료 · 매입과 반품 확정</strong><small>{formatDateTime(request.completedAt)} · 차량재고와 담당자별 미수금에 순액이 반영되었습니다.</small></div><button className="supplier-secondary" onClick={() => navigate(`/purchase-requests/${request.id}/statement?copy=storage`)} type="button">거래처 보관용 거래명세서</button><button className="supplier-secondary" onClick={() => navigate(`/purchase-requests/${request.id}/statement?copy=shipping`)} type="button">출고용 거래명세서</button></section>
        ) : <section className="supplier-return-banner"><strong>{request.status === 'returned' ? '담당자 수정 대기' : '담당자 작성 중'}</strong><span>{request.status === 'returned' ? `${purchaseReturnReasonLabel(request.returnReasonCode)}${request.returnMemo ? ` · ${request.returnMemo}` : ''}` : '담당자가 요청을 제출한 뒤 확인할 수 있습니다.'}</span></section>}

        <section className="supplier-summary-card supplier-purchase-summary">
          <div><span>요청 담당자 · 입고 차량</span><strong>{request.requesterName ?? '미지정'}</strong><small>{request.destinationStockLocationName ?? session.tenant.name}</small></div>
          <div><span>매입 제품</span><strong>{formatNumber(purchaseLines.length)}품목 · {formatNumber(purchaseQuantity)}개</strong><small>{formatCurrency(grossAmount)}</small></div>
          <div><span>반품 제품</span><strong className="return-value">{formatNumber(returnLines.length)}품목 · {formatNumber(returnQuantity)}개</strong><small className="return-value">− {formatCurrency(returnAmount)}</small></div>
          <div><span>차량 순재고변동</span><strong>{netStockQuantity >= 0 ? '+' : '−'} {formatNumber(Math.abs(netStockQuantity))}개</strong><small>매입수량 − 반품수량</small></div>
          <div><span>{request.status === 'completed' ? '확정 순매입금액' : '현재 순매입금액'}</span><strong className={currentAmount < 0 ? 'return-value' : ''}>{formatCurrency(currentAmount)}</strong><small>단가 수정 {appliedAdjustments.length}건</small></div>
          <div><span>담당자별 미수금 증감</span><strong>{currentAmount >= 0 ? '+' : '−'} {formatCurrency(Math.abs(currentAmount))}</strong><small>순매입금액과 동일</small></div>
        </section>

        {currentAmount < 0 && <p className="supplier-error">순매입금액은 음수가 될 수 없습니다. 출고완료 전에 매입·반품 단가를 확인해 주세요.</p>}

        {message && <div className="supplier-success">{message}</div>}
        {error && !returnOpen && !completeOpen && !priceLine && <div className="supplier-error" role="alert">{error}{correlationId && <small>문의 코드 {correlationId}</small>}</div>}
        <section className="supplier-table-card">
          <header className="supplier-lines-heading"><div><strong>출고할 매입 제품 · 받을 반품 제품</strong><span>확인 중에는 매입·반품 낱개단가를 수정할 수 있습니다. 제품·포장·수량·반품사유 변경은 요청을 반송해 담당자에게 요청하세요.</span></div><label>페이지당 <select value={size} onChange={(event) => { setSize(Number(event.target.value)); setPage(0) }}><option>10</option><option>20</option><option>50</option></select></label></header>
          <div className="supplier-table-scroll"><table>
            <thead><tr><th>구분</th><th>제품 · 코드</th><th>종류</th><th className="right">포장입력</th><th className="right">환산 낱개</th><th className="right">요청 낱개단가</th><th className="right">최종 낱개단가</th><th className="right">품목 금액</th><th>반품사유</th>{request.status === 'supplier_reviewing' && <th className="right">단가</th>}</tr></thead>
            <tbody>{lines.map((line) => {
              const adjusted = line.confirmedPurchaseBaseUnitPriceSnapshot !== line.requestedPurchaseBaseUnitPriceSnapshot
              const isReturn = line.lineAction === 'return'
              return <tr className={isReturn ? 'supplier-return-line' : undefined} key={line.id}>
                <td><span className={isReturn ? 'supplier-line-action return' : 'supplier-line-action purchase'}>{isReturn ? '반품' : '매입'}</span></td>
                <td><strong>{line.productName ?? '상품명 미등록'}</strong><small>{line.productCode ?? '코드 미등록'}</small></td>
                <td>{line.productVariantName ?? '기본'}</td>
                <td className="right tabular muted">{line.chargeableEnteredQuantity}{line.chargeablePackUnitName ?? line.chargeableUnitCodeSnapshot} × {line.chargeableBaseUnitsPerUnitSnapshot}</td>
                <td className="right tabular strong">{formatNumber(line.chargeableBaseQuantity)}개</td>
                <td className="right tabular">{formatPurchaseUnitPrice(line.requestedPurchaseBaseUnitPriceSnapshot)}</td>
                <td className="right tabular">{adjusted && <small className="strike">{formatPurchaseUnitPrice(line.requestedPurchaseBaseUnitPriceSnapshot)}</small>}<strong className={adjusted ? 'price-adjusted' : ''}>{formatPurchaseUnitPrice(line.confirmedPurchaseBaseUnitPriceSnapshot)}</strong>{adjusted && <small className="adjusted">단가수정</small>}</td>
                <td className={`right tabular ${isReturn ? 'return-value' : ''}`}><strong>{isReturn ? '− ' : ''}{formatCurrency(Math.abs(line.signedFinalPurchaseAmount))}</strong></td>
                <td>{isReturn ? <><strong>{returnReasonLabel(line.lineReturnReasonCode)}</strong><small>{line.lineReturnMemo ?? '추가 메모 없음'}</small></> : '—'}</td>
                {request.status === 'supplier_reviewing' && <td className="right"><button className="supplier-secondary small" disabled={busy} onClick={() => { setError(null); setCorrelationId(null); setPriceLine(line) }} type="button">수정</button></td>}
              </tr>
            })}</tbody>
          </table></div>
          <footer className="supplier-pagination"><span>총 {formatNumber(request.lines.length)}건 · {page + 1}/{pages} 페이지</span><div><button disabled={page === 0} onClick={() => setPage((value) => value - 1)} type="button">이전</button><button disabled={page + 1 >= pages} onClick={() => setPage((value) => value + 1)} type="button">다음</button></div></footer>
        </section>
        {appliedAdjustments.length > 0 && <p className="supplier-warning-note">반영된 단가 수정 {appliedAdjustments.length}건이 있습니다. 요청 당시 단가와 등록된 기준 매입단가는 변경되지 않습니다.</p>}
        <PurchaseRequestHistoryPanel requestId={request.id} version={request.versionToken} />
      </div>
      {priceLine && <SupplierPriceModal key={priceLine.id} busy={busy} error={error} correlationId={correlationId} product={`${priceLine.productName ?? '상품명 미등록'} · ${priceLine.productVariantName ?? '기본'} · ${priceLine.productCode ?? '코드 미등록'}`} quantity={priceLine.chargeableBaseQuantity} requestedPrice={priceLine.requestedPurchaseBaseUnitPriceSnapshot} currentPrice={priceLine.confirmedPurchaseBaseUnitPriceSnapshot} isReturn={priceLine.lineAction === 'return'} onClose={() => setPriceLine(null)} onSave={async (price, reason) => {
        const command = { versionToken: request.versionToken, requestDetailId: priceLine.id, adjustedPurchaseBaseUnitPrice: price, reasonCode: reason || null }
        const ok = await mutate(['price', request.id, command], async key => (await adjustPurchaseRequestPrice(requestContext, request.id, { ...command, idempotencyKey: key })).data, '최종 낱개단가를 저장했습니다.')
        if (ok) setPriceLine(null)
      }} />}
      {returnOpen && <ReturnModal busy={busy} error={error} correlationId={correlationId} lines={request.lines} purchaseItemCount={purchaseLines.length} requestNo={request.requestNo} requesterName={request.requesterName} returnItemCount={returnLines.length} onClose={() => setReturnOpen(false)} onSubmit={async (reason, memo, lineRemarks) => {
        const command = { versionToken: request.versionToken, reasonCode: reason, memo, lineRemarks }
        const ok = await mutate(['return', request.id, command], async key => (await returnPurchaseRequest(requestContext, request.id, { ...command, idempotencyKey: key })).data, '담당자에게 요청을 반송했습니다.')
        if (ok) setReturnOpen(false)
      }} />}
      {completeOpen && <ConfirmModal adjustments={appliedAdjustments.length} busy={busy} error={error} correlationId={correlationId} destinationName={request.destinationStockLocationName} grossAmount={grossAmount} netAmount={currentAmount} netStockQuantity={netStockQuantity} onClose={() => setCompleteOpen(false)} onConfirm={() => void complete()} purchaseItemCount={purchaseLines.length} purchaseQuantity={purchaseQuantity} requestNo={request.requestNo} requesterName={request.requesterName} returnAmount={returnAmount} returnItemCount={returnLines.length} returnQuantity={returnQuantity} />}
    </main>
  )
}

const returnReasons = [
  ['stock_unavailable', '요청 수량 부족 · 현장 재고 없음'],
  ['product_unavailable', '제품 취급 중단 · 대체 필요'],
  ['return_confirmation_required', '반품 제품·수량 확인 필요'],
  ['request_confirmation', '요청 내용 확인 필요'],
  ['other', '기타'],
] as const

function ReturnModal({ busy, error, correlationId, lines, onClose, onSubmit, purchaseItemCount, requestNo, requesterName, returnItemCount }: { busy: boolean; error: string | null; correlationId: string | null; lines: PurchaseRequestLine[]; onClose: () => void; onSubmit: (reason: string, memo: string | null, lineRemarks: ReturnPurchaseRequestInput['lineRemarks']) => Promise<void>; purchaseItemCount: number; requestNo: string; requesterName: string | null; returnItemCount: number }) {
  const dialogFocus = usePurchaseDialog(onClose, busy, error)
  const [reason, setReason] = useState<(typeof returnReasons)[number][0]>(returnReasons[0][0])
  const [memo, setMemo] = useState('')
  const [lineRemarks, setLineRemarks] = useState<Record<string, string>>({})
  const remarks = lines.filter(line => lineRemarks[line.id]?.trim()).map(line => ({ requestDetailId: line.id, remark: lineRemarks[line.id].trim() }))
  return <div className="supplier-modal-backdrop"><section {...dialogFocus} tabIndex={-1} role="dialog" aria-busy={busy} aria-modal="true" aria-labelledby="return-request-title" className="supplier-modal supplier-return-modal"><header><div><strong id="return-request-title">요청 전체를 반송할까요?</strong><span>{requestNo} · {requesterName ?? '담당자'} · 매입 {formatNumber(purchaseItemCount)}품목 · 반품 {formatNumber(returnItemCount)}품목</span></div><button disabled={busy} aria-label="요청 반송 닫기" onClick={onClose} type="button">×</button></header>
    {error && <div className="supplier-error" role="alert" tabIndex={-1}>{error}{correlationId && <small>문의 코드 {correlationId}</small>}</div>}
    <fieldset className="supplier-return-reasons" disabled={busy}><legend>전체 반송사유 <em>필수</em></legend>{returnReasons.map(([value, label]) => <label className={reason === value ? 'active' : ''} key={value}><input checked={reason === value} name="return-reason" onChange={() => setReason(value)} type="radio" /><span>{label}</span></label>)}</fieldset>
    <label className="supplier-return-memo">전체 반송 메모{reason === 'other' && <small>기타 사유는 내용을 직접 입력해 주세요.</small>}<textarea disabled={busy} required={reason === 'other'} maxLength={500} rows={2} value={memo} onChange={event => setMemo(event.target.value)} /></label>
    <fieldset className="supplier-line-remarks" disabled={busy}><legend>품목별 메모 <small>· 선택</small></legend>{lines.map((line) => <label key={line.id}><span>{line.productName ?? '제품'} · {line.productVariantName ?? '기본'}{line.lineAction === 'return' ? ' · 반품' : ''}</span><input maxLength={500} aria-label={`${line.productName ?? '제품'} ${line.productVariantName ?? '기본'} 품목별 메모`} onChange={(event) => setLineRemarks((current) => ({ ...current, [line.id]: event.target.value }))} placeholder={line.lineAction === 'return' ? '반품 확인 요청 내용을 입력하세요' : '제품별 참고사항을 입력하세요'} value={lineRemarks[line.id] ?? ''} /></label>)}</fieldset>
    {remarks.length > 100 && <p className="supplier-field-error">품목별 메모는 한 번에 최대 100개까지 작성할 수 있습니다.</p>}
    <p className="supplier-warning-note">반송하면 담당자 모바일에서 <b>수정 가능 상태</b>로 바뀌고 담당자가 <b>제품 · 수량 · 단가 · 반품사유</b>를 고쳐 같은 요청번호의 새 수정본으로 재제출합니다. 매입처가 직접 수정할 수 없는 내용은 반송 메모로 전달해 주세요.</p>
    <footer><button className="supplier-secondary" disabled={busy} onClick={onClose} type="button">취소</button><button className="supplier-danger" disabled={busy || !reason || (reason === 'other' && !memo.trim()) || remarks.length > 100} onClick={() => void onSubmit(reason, memo.trim() || null, remarks)} type="button">{busy ? '반송 중…' : '요청 전체 반송'}</button></footer>
  </section></div>
}

function ConfirmModal({ adjustments, busy, error, correlationId, destinationName, grossAmount, netAmount, netStockQuantity, onClose, onConfirm, purchaseItemCount, purchaseQuantity, requestNo, requesterName, returnAmount, returnItemCount, returnQuantity }: { adjustments: number; busy: boolean; error: string | null; correlationId: string | null; destinationName: string | null; grossAmount: number; netAmount: number; netStockQuantity: number; onClose: () => void; onConfirm: () => void; purchaseItemCount: number; purchaseQuantity: number; requestNo: string; requesterName: string | null; returnAmount: number; returnItemCount: number; returnQuantity: number }) {
  const dialogFocus = usePurchaseDialog(onClose, busy, error)
  return <div className="supplier-modal-backdrop"><section {...dialogFocus} tabIndex={-1} role="dialog" aria-busy={busy} aria-modal="true" aria-labelledby="complete-request-title" className="supplier-modal supplier-complete-modal"><header><div><strong id="complete-request-title">출고완료로 확정할까요?</strong><span>{requestNo} · {requesterName ?? '담당자'} · {destinationName ?? '담당자 차량'}</span></div></header>{error && <div className="supplier-error" role="alert" tabIndex={-1}>{error}{correlationId && <small>문의 코드 {correlationId}</small>}</div>}<div className="supplier-confirm-list supplier-complete-confirm-list"><ModalRow label="매입 제품" value={`${formatNumber(purchaseItemCount)}품목 · ${formatNumber(purchaseQuantity)}개`} /><ModalRow label="총 매입금액" value={formatCurrency(grossAmount)} /><hr /><ModalRow label="반품 제품" tone="return-value" value={`${formatNumber(returnItemCount)}품목 · ${formatNumber(returnQuantity)}개`} /><ModalRow label="총 반품금액" tone="return-value" value={returnAmount ? `− ${formatCurrency(returnAmount)}` : formatCurrency(0)} /><hr /><ModalRow label="차량 순재고변동" tone={netStockQuantity < 0 ? 'return-value' : 'green'} value={`${netStockQuantity >= 0 ? '+' : '−'} ${formatNumber(Math.abs(netStockQuantity))}개`} /><ModalRow label="순매입금액" strong tone="price-adjusted" value={formatCurrency(netAmount)} /><ModalRow label="담당자별 미수금 증감" strong tone="return-value" value={`+ ${formatCurrency(netAmount)}`} /><hr /><ModalRow label="담당자 요청단가와 다른 품목" tone={adjustments ? 'price-adjusted' : 'muted'} value={`${formatNumber(adjustments)}건`} /></div><p className="supplier-warning-note"><b>전량 출고와 전체 반품 인수를 함께 확정합니다.</b> 부분출고·일부 반품 승인은 없습니다. 확정 후에는 매입처 화면에서 수정·취소할 수 없고, 정정이 필요하면 본사 관리자가 역거래로 처리합니다.</p><footer><button className="supplier-secondary" disabled={busy} onClick={onClose} type="button">계속 확인</button><button className="supplier-primary" disabled={busy || netAmount < 0} onClick={onConfirm} type="button">{busy ? '처리 중…' : '출고완료 확정'}</button></footer><p className="supplier-idempotency-note">중복 클릭이나 네트워크 재시도로 같은 요청이 다시 도착해도 두 번째 출고완료는 만들어지지 않고 기존 결과가 표시됩니다.</p></section></div>
}

function ModalRow({ label, strong = false, tone, value }: { label: string; strong?: boolean; tone?: string; value: string }) {
  return <div className="supplier-modal-row"><span>{label}</span><strong className={`${tone ?? ''}${strong ? ' strong' : ''}`.trim()}>{value}</strong></div>
}

function usePurchaseDialog(onClose: () => void, busy: boolean, error: string | null) {
  const focus = useDialogFocus<HTMLElement>({ onDismiss: onClose, busy })
  useEffect(() => { if (error) focus.ref.current?.querySelector<HTMLElement>('[role="alert"]')?.focus() }, [error, focus.ref])
  return focus
}

function returnReasonLabel(code: string | null) {
  if (code === 'damaged') return '파손'
  if (code === 'expired') return '유효기간'
  if (code === 'exchange') return '교환'
  if (code === 'overstock') return '과재고'
  return code ? code.replaceAll('_', ' ') : '반품사유 미등록'
}
