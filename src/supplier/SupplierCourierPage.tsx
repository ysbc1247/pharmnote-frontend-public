import { courierCompletionRolledBack } from '../shared/courierCompletionRetry'
import { parseCourierShippingFee, type CourierCompletionCommand, type CourierCompletionResult } from '../api/courierSettlement'
import { CourierFeeInput, CourierSettlementSummary } from '../shared/CourierSettlement'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import type { CourierRequest, CourierRequestLine, CourierRequestStatus, PurchaseStatement } from '../api/types'
import { ApiError } from '../api/client'
import { useApiQuery } from '../api/useApiQuery'
import { useApiPagedQuery } from '../api/useApiPagedQuery'
import { useAuth } from '../auth/authContextState'
import { QueryState } from '../shared/QueryState'
import { displayCourierRequestNumber } from '../shared/courierRequestNumber'
import { CourierPriceReviewNotice } from '../shared/CourierPriceReviewNotice'
import { courierPriceReviewRequired, courierLineAmount, formatCourierUnitPrice } from '../shared/courierPrice'
import { useDialogFocus } from '../shared/useDialogFocus'
import { formatCurrency, formatDateTime, formatNumber } from '../shared/format'
import {
  adjustCourierPurchasePrice,
  completeCourierShipment,
  listCourierTradeStatements,
  requestCourierRevision,
  startCourierReview,
} from './supplierWorkspaceApi'
import { SupplierPriceModal } from './SupplierPriceModal'
import { supplierPriceReasonLabel } from '../purchase/purchaseFormatting'
import { Metric } from './SupplierPurchaseRequestsPage'
import { SupplierStatus, SupplierTopbar } from './SupplierShell'
import { businessDate, inRequestPeriod, requestPeriod } from './requestPeriod'

const filters: Array<{ label: string; value: CourierRequestStatus | 'all' }> = [
  { label: '전체', value: 'all' },
  { label: '확인 대기', value: 'requested' },
  { label: '확인 중', value: 'in_review' },
  { label: '반송', value: 'revision_requested' },
  { label: '출고완료', value: 'completed' },
]

export function SupplierCourierPage() {
  const { requestId } = useParams()
  const { session } = useAuth()
  return requestId ? <SupplierCourierDetail key={`${session?.tenant.id}:${session?.user.id}:${requestId}`} requestId={requestId} /> : <SupplierCourierList />
}

function SupplierCourierList() {
  const navigate = useNavigate()
  const query = useApiPagedQuery<CourierRequest>('/api/v1/courier-requests?page=0&size=100')
  const { session } = useAuth()
  const [params, setParams] = useSearchParams()
  const filter = params.get('status') ?? 'all'
  const search = params.get('search') ?? ''
  const period = requestPeriod(params.get('period'), '7')
  const owner = params.get('owner') ?? 'all'
  const timeZone = session?.tenant.timezone ?? 'Asia/Seoul'
  const changeFilter = (name: string, value: string) => setParams((current) => { const next = new URLSearchParams(current); next.set(name, value); return next })
  const requests = useMemo(() => query.data ?? [], [query.data])
  const visible = useMemo(() => requests.filter((request) => {
    if (!inRequestPeriod(request.requestedAt, period, timeZone)) return false
    if (owner !== 'all' && request.salesRepUserId !== owner) return false
    if (filter !== 'all' && request.status !== filter) return false
    const needle = search.trim().toLocaleLowerCase('ko-KR')
    if (!needle) return true
    return [request.requestNo, request.accountName, request.salesRepName, request.recipientName]
      .filter(Boolean).some((value) => value?.toLocaleLowerCase('ko-KR').includes(needle))
  }), [filter, owner, period, requests, search, timeZone])
  const owners = [...new Map(requests.map((request) => [request.salesRepUserId, request.salesRepName ?? '담당자 미지정'])).entries()]
  const count = (status: CourierRequestStatus) => requests.filter((request) => {
    if (request.status !== status) return false
    if (status !== 'completed') return true
    return request.completedAt ? businessDate(request.completedAt, timeZone) === businessDate(new Date(), timeZone) : false
  }).length

  return <main className="supplier-page"><SupplierTopbar subtitle="약국 직배송 요청 · 우리 매입처 접수분" title="택배요청" /><div className="supplier-page-body">
    <section className="supplier-metrics"><Metric label="확인 대기" tone="wait" value={count('requested')} /><Metric label="확인 중" tone="checking" value={count('in_review')} /><Metric label="반송" tone="returned" value={count('revision_requested')} /><Metric label="오늘 출고완료" tone="done" value={count('completed')} /></section>
    <section className="supplier-toolbar"><div className="supplier-filter-chips">{filters.map((item) => <button className={filter === item.value ? 'active' : ''} key={item.value} onClick={() => changeFilter('status', item.value)} type="button">{item.label}</button>)}</div><div className="supplier-search-row"><label><span>⌕</span><input aria-label="택배요청 검색" onChange={(event) => changeFilter('search', event.target.value)} placeholder="약국명 · 요청번호 검색" type="search" value={search} /></label><select aria-label="택배요청 담당자" onChange={(event) => changeFilter('owner', event.target.value)} value={owner}><option value="all">담당자 · 전체</option>{owners.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select><select aria-label="택배요청 기간" onChange={(event) => changeFilter('period', event.target.value)} value={period}><option value="7">최근 7일</option><option value="30">최근 30일</option><option value="90">최근 90일</option><option value="all">전체 기간</option></select></div></section>
    <QueryState correlationId={query.correlationId} empty={!query.loading && !query.error && visible.length === 0} emptyDescription="담당자가 약국 직배송 요청을 보내면 여기에 표시됩니다. 차량입고 요청은 출고요청 메뉴에서 확인하세요." emptyTitle="접수된 택배요청이 없습니다" error={query.error} loading={query.loading} onRetry={() => void query.reload()} />
    {!query.loading && !query.error && visible.length > 0 && <section className="supplier-table-card"><div className="supplier-table-scroll"><table><thead><tr><th>요청번호 · 유형</th><th>담당자</th><th>요청일시</th><th>약국</th><th>배송지</th><th className="right">품목</th><th className="right">매입 낱개수량</th><th className="right">현재 매입금액</th><th>상태</th><th /></tr></thead><tbody>{visible.map((request) => {
      const adjusted = request.lines.filter((line) => line.purchasePriceAdjustmentReason).length
      const amount = request.lines.reduce((total, line) => total + courierLineAmount(line.requestedQuantity, line.currentPurchaseUnitPrice ?? 0), 0)
      return <tr key={request.id}><td><strong className="supplier-number">{displayCourierRequestNumber(request.requestNo)}</strong><span className="supplier-type-badge courier">약국 직배송</span></td><td><strong>{request.salesRepName ?? '담당자 미지정'}</strong></td><td className="muted tabular">{formatDateTime(request.requestedAt)}</td><td><strong>{request.accountName ?? request.recipientName}</strong></td><td className="muted">{request.addressLine1}</td><td className="right tabular">{formatNumber(request.lines.length)}</td><td className="right tabular">{formatNumber(request.lines.reduce((total, line) => total + line.requestedQuantity, 0))}</td><td className="right tabular"><strong>{formatCurrency(amount)}</strong>{adjusted > 0 && <small className="adjusted">단가 수정 {adjusted}건</small>}</td><td><SupplierStatus status={request.status} /></td><td className="right"><button className={request.status === 'requested' ? 'supplier-primary small' : 'supplier-secondary small'} onClick={() => navigate(`/courier/${request.id}`)} type="button">{request.status === 'requested' ? '확인 시작' : request.status === 'in_review' ? '이어서 확인' : '상세 보기'}</button></td></tr>
    })}</tbody></table></div></section>}
    <p className="supplier-info-note">이 목록에는 담당자가 <b>우리 매입처로 보낸 약국 직배송 요청</b>만 표시됩니다. 전량출고가 불가능하면 부분출고하지 않고 요청 전체를 반송합니다.</p>
  </div></main>
}

function SupplierCourierDetail({ requestId }: { requestId: string }) {
  const navigate = useNavigate()
  const { requestContext } = useAuth()
  const query = useApiQuery<CourierRequest>(`/api/v1/courier-requests/${encodeURIComponent(requestId)}`)
  const [request, setRequest] = useState<CourierRequest | null>(null)
  const [priceLine, setPriceLine] = useState<CourierRequestLine | null>(null)
  const [revisionOpen, setRevisionOpen] = useState(false)
  const [completeOpen, setCompleteOpen] = useState(false)
  const [statements, setStatements] = useState<PurchaseStatement[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const completionCommand = useRef<CourierCompletionCommand | null>(null)
  const [shippingFee, setShippingFee] = useState('')
  const [completionRejected, setCompletionRejected] = useState(false)
  const [completion, setCompletion] = useState<CourierCompletionResult | null>(null)
  const pending = useRef(false)
  const mounted = useRef(true)
  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])

  useEffect(() => setRequest(query.data), [query.data])
  useEffect(() => {
    if (request?.status === 'completed' && requestContext) {
      void listCourierTradeStatements(requestContext, request.id).then((response) => setStatements(response.data)).catch(() => undefined)
    }
  }, [request?.id, request?.status, requestContext])

  const action = async (work: () => Promise<CourierRequest>, onSuccess?: () => void) => {
    setBusy(true); setError(null)
    try { setRequest(await work()); onSuccess?.() } catch (caught) { setError(courierError(caught, '요청을 처리하지 못했습니다.')) } finally { setBusy(false) }
  }

  if (!request && (query.loading || query.error)) return <main className="supplier-page"><SupplierTopbar back onBack={() => navigate('/courier')} title="택배요청 상세" /><div className="supplier-page-body"><QueryState error={query.error} loading={query.loading} onRetry={() => void query.reload()} /></div></main>
  if (!request || !requestContext) return null
  const purchaseTotal = request.lines.reduce((total, line) => total + courierLineAmount(line.requestedQuantity, line.currentPurchaseUnitPrice ?? 0), 0)
  const requestedTotal = request.lines.reduce((total, line) => total + courierLineAmount(line.requestedQuantity, line.requestedPurchaseUnitPrice ?? 0), 0)
  const saleTotal = request.lines.reduce((total, line) => total + courierLineAmount(line.requestedQuantity, line.saleUnitPrice), 0)
  const adjustmentCount = request.lines.filter((line) => line.purchasePriceAdjustmentReason).length
  const externalStatement = statements.find((statement) => statement.statementTypeCode === 'external_purchase')
  const saleStatement = statements.find((statement) => statement.statementTypeCode === 'account_sale')

  const startReview = async () => action(async () => (await startCourierReview(requestContext, request.id)).data)
  const complete = async () => {
    if (pending.current || courierPriceReviewRequired(request) || parseCourierShippingFee(shippingFee) == null) return
    pending.current = true
    setCompletionRejected(false)
    setBusy(true); setError(null)
    completionCommand.current ??= { lines: request.lines.map((line) => ({ courierRequestDetailId: line.id, shippedQuantity: line.requestedQuantity, shortageQuantity: 0 })), supplierStatementNumber: null, shippingFee: parseCourierShippingFee(shippingFee)!, note: '매입처 Web 전량 출고', idempotencyKey: crypto.randomUUID() }
    try {
      const result = await completeCourierShipment(requestContext, request.id, completionCommand.current)
      if (!mounted.current) return
      setCompletion(result.data)
      setRequest(current => current ? { ...current, ...result.data, status: 'completed' } : current)
      completionCommand.current = null
      setCompleteOpen(false)
      void query.reload()
    } catch (caught) {
      if (!mounted.current) return
      setError(courierError(caught, '출고완료를 처리하지 못했습니다.'))
      if (caught instanceof ApiError && courierCompletionRolledBack(caught.status, caught.code)) { setCompletionRejected(true); await query.reload() }
      else if (caught instanceof ApiError && caught.status === 409) await query.reload()
    } finally { pending.current = false; if (mounted.current) setBusy(false) }
  }

  const requestNumber = displayCourierRequestNumber(request.requestNo)

  return <main className="supplier-page"><SupplierTopbar back onBack={() => navigate('/courier')} status={request.status} subtitle={`${request.salesRepName ?? '담당자'} · ${formatDateTime(request.requestedAt)} 요청 · ${request.accountName ?? request.recipientName} 직배송`} title={requestNumber} /><div className="supplier-page-body supplier-detail-stack">
    {request.status === 'requested' && <section className="supplier-action-bar"><div><strong>아직 확인을 시작하지 않았습니다</strong><span>확인을 시작하면 담당자는 이 요청을 회수할 수 없습니다.</span></div><button className="supplier-primary" disabled={busy} onClick={() => void startReview()} type="button">확인 시작</button></section>}
    {request.status === 'in_review' && <section className="supplier-action-bar"><div><strong>확인 중</strong><span>단가 수정은 상태를 바꾸지 않습니다. 전량출고가 불가능하면 요청 전체를 반송하세요.</span></div><button className="supplier-secondary" onClick={() => navigate(`/courier/${request.id}/statements?preview=1`)} type="button">거래명세서 미리보기</button><button className="supplier-danger-outline" disabled={busy} onClick={() => { setError(null); setRevisionOpen(true) }} type="button">요청 반송</button><button className="supplier-primary" disabled={busy || courierPriceReviewRequired(request)} onClick={() => { setError(null); setCompleteOpen(true) }} type="button">출고완료</button></section>}
    {request.status === 'revision_requested' && <section className="supplier-return-banner"><strong>담당자 수정 대기</strong><span>{request.note ?? '전체 요청을 반송했습니다.'}</span></section>}
    {request.status === 'completed' && <section className="supplier-complete-banner"><span>✓</span><div><strong>출고완료 · {formatDateTime(request.completedAt)}</strong><small>{requestNumber} · {request.accountName ?? request.recipientName} 직배송 · 총 {formatNumber(request.lines.reduce((total, line) => total + line.shippedQuantity, 0))}개</small></div><button className="supplier-secondary" onClick={() => navigate('/courier')} type="button">목록으로</button></section>}
    {error && !priceLine && !revisionOpen && !completeOpen && <div className="supplier-error" role="alert">{error}</div>}
    <CourierPriceReviewNotice request={request} />
    {request.status === 'completed' && <section className="supplier-result-metrics"><ResultCard label="외부매입 확정" note={`${externalStatement?.supplierNameSnapshot ?? request.supplierName ?? '매입처'} → ${externalStatement?.buyerLegalNameSnapshot ?? '공급받는 자 확인 중'}`} value={formatCurrency(purchaseTotal)} /><ResultCard label="담당자별 미수금 증가" note={`${request.salesRepName ?? '담당자'} 정산계정에 반영`} tone="red" value={request.representativeSettlementTotal == null ? '기록 없음' : `+ ${formatCurrency(request.representativeSettlementTotal)}`} /><ResultCard label="약국 매출 · 미수금" note={`${saleStatement?.buyerLegalNameSnapshot ?? request.accountName ?? '약국'} 매출과 미수금 생성`} tone="green" value={formatCurrency(saleTotal)} /><ResultCard label="차량재고 변동" note="약국 직배송 · 차량 경유 없음" tone="muted" value="없음" /></section>}
    {request.status === 'completed' && <CourierSettlementSummary settlement={completion ?? request} requester={request.salesRepName ?? '담당자'} />}
    <PharmacySnapshot request={request} />
    <CourierLines editable={request.status === 'in_review'} lines={request.lines} onEdit={(line) => { setError(null); setPriceLine(line) }} />
    {request.status === 'requested' && <p className="supplier-info-note">표시된 금액은 <b>요청 당시 매입단가 기준</b>이며 단가 수정은 확인 시작 이후에만 가능합니다.</p>}
    <p className="supplier-info-note">약국 판매단가는 담당자가 확정한 값이며 <b>매입처가 수정할 수 없습니다</b>. 약국 직배송이므로 담당자 차량재고는 증가하지 않습니다.</p>
    {request.status === 'completed' && <section className="supplier-statement-links"><strong>거래명세서 2건</strong><div><button onClick={() => navigate(`/courier/${request.id}/statements`)} type="button"><span>▧</span><div><strong>거래명세서 함께 출력</strong><small>외부매입 · {externalStatement?.supplierNameSnapshot ?? request.supplierName ?? '매입처'} → {externalStatement?.buyerLegalNameSnapshot ?? '공급받는 자 확인 중'}</small><small>약국매출 · {saleStatement?.supplierNameSnapshot ?? '공급자 확인 중'} → {saleStatement?.buyerLegalNameSnapshot ?? request.accountName ?? '약국'}</small></div><b>›</b></button></div><p>외부매입과 약국매출의 거래 당사자와 가격을 각각 확인한 뒤 한 번에 출력합니다.</p></section>}
  </div>
  {priceLine && <SupplierPriceModal busy={busy} error={error} product={`${priceLine.productName ?? '상품명 미등록'} · ${priceLine.variantName ?? '기본'} · ${priceLine.supplierProductCode ?? priceLine.productCode ?? '코드 미등록'}`} quantity={priceLine.requestedQuantity} requestedPrice={priceLine.requestedPurchaseUnitPrice ?? 0} currentPrice={priceLine.currentPurchaseUnitPrice ?? priceLine.requestedPurchaseUnitPrice ?? 0} onClose={() => setPriceLine(null)} onSave={(price, reason) => action(async () => (await adjustCourierPurchasePrice(requestContext, request.id, { courierRequestDetailId: priceLine.id, adjustedPurchaseBaseUnitPrice: price, reason: supplierPriceReasonLabel(reason), idempotencyKey: crypto.randomUUID() })).data, () => setPriceLine(null))} />}
  {revisionOpen && <CourierRevisionModal busy={busy} error={error} lines={request.lines} onClose={() => setRevisionOpen(false)} onSubmit={(reason) => action(async () => (await requestCourierRevision(requestContext, request.id, { reason })).data, () => setRevisionOpen(false))} />}
  {completeOpen && <CourierCompletionModal onRestart={completionRejected && !query.loading && !query.error && request.status === 'in_review' && !request.shippingFeeConfirmed && !courierPriceReviewRequired(request) ? () => { completionCommand.current = null; setCompletionRejected(false); setShippingFee(''); setCompleteOpen(false); setError(null) } : undefined} fee={shippingFee} onFeeChange={setShippingFee} feeLocked={Boolean(completionCommand.current)} requester={request.salesRepName ?? '담당자'} address={`${request.addressLine1}${request.addressLine2 ? ` ${request.addressLine2}` : ''}`} adjustmentCount={adjustmentCount} busy={busy} error={error} priceReviewRequired={courierPriceReviewRequired(request)} onClose={() => setCompleteOpen(false)} onConfirm={() => void complete()} pharmacy={request.accountName ?? request.recipientName} purchaseTotal={purchaseTotal} quantity={request.lines.reduce((total, line) => total + line.requestedQuantity, 0)} recipient={`${request.recipientName} · ${request.phone}`} requestedTotal={requestedTotal} saleTotal={saleTotal} />}
  </main>
}

function PharmacySnapshot({ request }: { request: CourierRequest }) {
  return <section className="supplier-pharmacy-card"><div><strong>{request.accountName ?? request.recipientName}</strong><span className="supplier-type-badge courier">약국 직배송</span><small>배송지 정보는 요청할 때 저장한 정보입니다.</small></div><div><small>배송지</small><strong>{request.addressLine1}{request.addressLine2 ? ` ${request.addressLine2}` : ''}</strong></div><div><small>수령인 · 연락처</small><strong>{request.recipientName} · {request.phone}</strong></div>{request.note && <p>수령 메모 · {request.note}</p>}</section>
}

function CourierLines({ editable, lines, onEdit }: { editable: boolean; lines: CourierRequestLine[]; onEdit: (line: CourierRequestLine) => void }) {
  const purchaseTotal = lines.reduce((total, line) => total + courierLineAmount(line.requestedQuantity, line.currentPurchaseUnitPrice ?? 0), 0)
  const requestedTotal = lines.reduce((total, line) => total + courierLineAmount(line.requestedQuantity, line.requestedPurchaseUnitPrice ?? 0), 0)
  return <section className="supplier-table-card"><div className="supplier-table-scroll"><table><thead><tr><th>제품 · 코드</th><th>종류</th><th className="right">포장</th><th className="right">매입 낱개수량</th><th className="right">매입 낱개단가</th><th className="right">line 금액</th><th className="right readonly">약국 판매단가</th>{editable && <th className="right">단가</th>}</tr></thead><tbody>{lines.map((line) => {
    const adjusted = line.currentPurchaseUnitPrice !== line.requestedPurchaseUnitPrice
    const quantity = line.status === 'shipped' ? line.shippedQuantity : line.requestedQuantity
    return <tr key={line.id}><td><strong>{line.productName ?? '상품명 미등록'}</strong><small>{line.supplierProductCode ?? line.productCode ?? '코드 미등록'}</small></td><td>{line.variantName ?? '기본'}</td><td className="right tabular muted">{formatNumber(quantity)}낱개 × 1</td><td className="right tabular strong">{formatNumber(quantity)}개</td><td className="right tabular">{adjusted && <small className="strike">{formatCourierUnitPrice(line.requestedPurchaseUnitPrice ?? 0)}</small>}<strong className={adjusted ? 'price-adjusted' : ''}>{formatCourierUnitPrice(line.currentPurchaseUnitPrice ?? 0)}</strong>{line.purchasePriceAdjustmentReason && <small className="adjusted">{line.purchasePriceAdjustmentReason}</small>}</td><td className="right tabular">{adjusted && <small className="strike">{formatCurrency(courierLineAmount(line.requestedQuantity, line.requestedPurchaseUnitPrice ?? 0))}</small>}<strong>{formatCurrency(courierLineAmount(quantity, line.currentPurchaseUnitPrice ?? 0))}</strong></td><td className="right tabular readonly"><strong>{formatCourierUnitPrice(line.saleUnitPrice)}</strong><small>{line.priceProvenanceRefreshRequired ? '담당자 재확인 필요' : '담당자 확정'}</small></td>{editable && <td className="right"><button className="supplier-secondary small" onClick={() => onEdit(line)} type="button">수정</button></td>}</tr>
  })}</tbody></table></div><footer className="supplier-courier-total"><div><span>매입 낱개수량</span><strong>{formatNumber(lines.reduce((total, line) => total + (line.status === 'shipped' ? line.shippedQuantity : line.requestedQuantity), 0))}개</strong></div><i /><div><span>요청 시 매입금액</span><strong className={purchaseTotal !== requestedTotal ? 'strike' : ''}>{formatCurrency(requestedTotal)}</strong></div><div><span>현재 매입금액</span><strong>{formatCurrency(purchaseTotal)}</strong></div><p>제품·종류·수량은 읽기전용입니다.<br />매입처는 매입 낱개단가와 remark만 수정합니다.</p></footer></section>
}

function ResultCard({ label, note, tone = '', value }: { label: string; note: string; tone?: string; value: string }) { return <div className={tone}><span>{label}</span><strong>{value}</strong><small>{note}</small></div> }

function CourierRevisionModal({ busy, error, lines, onClose, onSubmit }: { busy: boolean; error: string | null; lines: CourierRequestLine[]; onClose: () => void; onSubmit: (reason: string) => Promise<void> }) {
  const focus = useCourierDialog(onClose, busy, error)
  const options = ['요청 수량 부족 · 현장 재고 없음', '제품 취급 중단 · 대체 필요', '배송지·수령인 확인 필요', '요청 내용 확인 필요', '기타']
  const [reason, setReason] = useState(options[0])
  const [remarks, setRemarks] = useState<Record<string, string>>({})
  const payload = [reason, ...lines.map((line) => remarks[line.id]?.trim() ? `[${line.productName ?? '제품'} · ${line.variantName ?? '기본'}] ${remarks[line.id].trim()}` : '').filter(Boolean)].join('\n')
  return <div className="supplier-modal-backdrop"><section {...focus} tabIndex={-1} aria-busy={busy} aria-modal="true" role="dialog" aria-labelledby="courier-return-title" className="supplier-modal supplier-return-modal"><header><div><strong id="courier-return-title">요청 전체를 반송할까요?</strong><span>전량출고가 불가능하면 부분출고하지 않고 요청 전체를 반송합니다.</span></div><button disabled={busy} aria-label="택배요청 반송 닫기" onClick={onClose} type="button">×</button></header>{error && <p className="supplier-error" role="alert">{error}</p>}<fieldset disabled={busy} className="supplier-return-reasons"><legend>전체 반송사유 <em>필수</em></legend>{options.map((option) => <label className={reason === option ? 'active' : ''} key={option}><input checked={reason === option} name="reason" onChange={() => setReason(option)} type="radio" /><span>{option}</span></label>)}</fieldset><fieldset disabled={busy} className="supplier-line-remarks"><legend>상품별 remark <small>· 선택</small></legend>{lines.map((line) => <label key={line.id}><span>{line.productName ?? '제품'} · {line.variantName ?? '기본'}</span><input aria-label={`${line.productName ?? '제품'} 상품별 remark`} onChange={(event) => setRemarks((current) => ({ ...current, [line.id]: event.target.value }))} placeholder="선택 입력" value={remarks[line.id] ?? ''} /></label>)}</fieldset><p className="supplier-warning-note">반송 후 담당자가 Mobile에서 수정·재제출하며 매입·재고·약국 매출은 변하지 않습니다. 전량출고가 불가능하면 부분출고 대신 요청 전체를 반송합니다.</p><footer><button className="supplier-secondary" disabled={busy} onClick={onClose} type="button">취소</button><button className="supplier-danger" disabled={busy || !reason} onClick={() => void onSubmit(payload)} type="button">요청 전체 반송</button></footer></section></div>
}

function CourierCompletionModal({ onRestart, fee, onFeeChange, feeLocked, requester, address, adjustmentCount, busy, error, priceReviewRequired, onClose, onConfirm, pharmacy, purchaseTotal, quantity, recipient, requestedTotal, saleTotal }: { onRestart?: () => void; fee: string; onFeeChange: (value: string) => void; feeLocked: boolean; requester: string; address: string; adjustmentCount: number; busy: boolean; error: string | null; priceReviewRequired: boolean; onClose: () => void; onConfirm: () => void; pharmacy: string; purchaseTotal: number; quantity: number; recipient: string; requestedTotal: number; saleTotal: number }) {
  const focus = useCourierDialog(onClose, busy, error)
  return <div className="supplier-modal-backdrop"><section {...focus} tabIndex={-1} aria-busy={busy} aria-modal="true" role="dialog" aria-labelledby="courier-complete-title" className="supplier-modal supplier-courier-complete-modal"><header><div><strong id="courier-complete-title">택배 출고를 완료할까요?</strong><span>{pharmacy} · 약국 직배송</span></div></header>{error && <p className="supplier-error" role="alert">{error}</p>}<div className="supplier-confirm-list"><CourierModalRow label="약국" value={pharmacy} /><CourierModalRow label="배송주소" value={address} /><CourierModalRow label="수령인" value={recipient} /><hr /><CourierModalRow label="최종 출고 제품" value={`${formatNumber(quantity)}개`} /><CourierModalRow label="요청 시 매입금액" tone={requestedTotal !== purchaseTotal ? 'strike' : undefined} value={formatCurrency(requestedTotal)} /><CourierModalRow label="최종 매입금액" strong tone="price-adjusted" value={formatCurrency(purchaseTotal)} /><CourierModalRow label="단가 수정" tone={adjustmentCount ? 'price-adjusted' : 'muted'} value={`${formatNumber(adjustmentCount)}건`} /></div><CourierFeeInput value={fee} onChange={onFeeChange} disabled={busy} locked={feeLocked} goodsAmount={purchaseTotal} requester={requester} /><div className="supplier-created-summary"><strong>출고완료와 함께 생성될 결과</strong><span>상류 외부매입 <b>{formatCurrency(purchaseTotal)}</b></span><span>담당자 이번 정산 합계 <b>{parseCourierShippingFee(fee) == null ? '택배비 입력 필요' : formatCurrency(purchaseTotal + parseCourierShippingFee(fee)!)}</b></span><span>약국 매출 · 약국 미수금 <b>{formatCurrency(saleTotal)}</b></span><span>차량재고 변동 <b>없음</b></span><small>약국 직배송이므로 담당자 차량재고는 증가하지 않으며, 당사자와 가격이 다른 거래명세서 2건이 생성됩니다.</small></div><footer>{onRestart && <button className="supplier-secondary" disabled={busy} onClick={onRestart} type="button">최신 요청으로 다시 확인</button>}<button className="supplier-secondary" disabled={busy} onClick={onClose} type="button">계속 확인</button><button className="supplier-primary" disabled={busy || priceReviewRequired || parseCourierShippingFee(fee) == null} onClick={onConfirm} type="button">{busy ? '처리 중…' : '출고완료'}</button></footer></section></div>
}

function CourierModalRow({ label, strong = false, tone, value }: { label: string; strong?: boolean; tone?: string; value: string }) {
  return <div className="supplier-modal-row"><span>{label}</span><strong className={`${tone ?? ''}${strong ? ' strong' : ''}`.trim()}>{value}</strong></div>
}

function courierError(caught: unknown, fallback: string) {
  if (!(caught instanceof ApiError)) return fallback
  return `${caught.message}${caught.correlationId ? ` · 문의 코드: ${caught.correlationId}` : ''}`
}

function useCourierDialog(onDismiss: () => void, busy: boolean, error: string | null) {
  const focus = useDialogFocus<HTMLElement>({ onDismiss, busy })
  useEffect(() => { if (busy || error) focus.ref.current?.focus() }, [busy, error, focus.ref])
  return {
    ref: focus.ref,
    onKeyDown: (event: React.KeyboardEvent<HTMLElement>) => {
      if (busy && event.key === 'Tab') { event.preventDefault(); focus.ref.current?.focus() }
      else focus.onKeyDown(event)
    },
  }
}
