import { useEffect, useState } from 'react'
import { formatCurrency, formatNumber } from '../shared/format'
import { useDialogFocus } from '../shared/useDialogFocus'
import { formatPurchaseUnitPrice } from '../purchase/purchaseFormatting'
import { courierLineAmount } from '../shared/courierPrice'

const reasons = [
  ['contract_price_change', '계약단가 변경'],
  ['promotion_price', '행사·프로모션 단가'],
  ['quantity_discount', '수량 할인'],
  ['return_condition', '반품 상태 반영'],
  ['other', '기타'],
] as const

export function SupplierPriceModal({ busy, error, correlationId, product, quantity, requestedPrice, currentPrice, isReturn = false, onClose, onSave }: {
  busy: boolean
  error: string | null
  correlationId?: string | null
  product: string
  quantity: number
  requestedPrice: number
  currentPrice: number
  isReturn?: boolean
  onClose: () => void
  onSave: (price: number, reason: string) => Promise<void>
}) {
  const focus = useDialogFocus<HTMLElement>({ onDismiss: onClose, busy })
  useEffect(() => { if (error) focus.ref.current?.querySelector<HTMLElement>('[role="alert"]')?.focus() }, [error, focus.ref])
  const [priceText, setPriceText] = useState(String(currentPrice))
  const [reason, setReason] = useState('')
  const [changedAt] = useState(() => new Intl.DateTimeFormat('sv-SE', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Seoul' }).format(new Date()))
  const normalizedPrice = priceText.replaceAll(',', '')
  const price = Number(normalizedPrice)
  const valid = /^\d+(?:\.\d{1,4})?$/.test(normalizedPrice) && price > 0 && price < 100_000_000_000_000
  const before = courierLineAmount(quantity, requestedPrice)
  const after = valid ? courierLineAmount(quantity, price) : 0
  const delta = (after - before) * (isReturn ? -1 : 1)
  const amountLabel = isReturn ? '반품금액' : '매입금액'
  const signedAmount = (amount: number) => `${isReturn ? '− ' : ''}${formatCurrency(amount)}`
  const stepPrice = (step: number) => setPriceText(String(Math.max(0, Math.round(((valid ? price : 0) + step) * 10000) / 10000)))

  return <div className="supplier-modal-backdrop"><section {...focus} tabIndex={-1} aria-busy={busy} aria-modal="true" role="dialog" aria-labelledby="supplier-price-title" className="supplier-modal supplier-price-modal">
    <header><div><strong id="supplier-price-title">{isReturn ? '반품' : '매입'} 낱개단가 수정</strong><span>{product}</span></div></header>
    {error && <div className="supplier-error" role="alert" tabIndex={-1}>{error}{correlationId && <small>문의 코드 {correlationId}</small>}</div>}
    <div className="supplier-price-context"><PriceRow label={`${isReturn ? '반품' : '매입'} 낱개수량`} value={`${formatNumber(quantity)}개`} /><PriceRow label="담당자 요청단가" value={formatPurchaseUnitPrice(requestedPrice)} /><PriceRow label={`요청 ${amountLabel}`} value={signedAmount(before)} /></div>
    <label className="supplier-price-input-label">매입처 최종 낱개단가<div className={valid ? 'supplier-price-input' : 'supplier-price-input invalid'}><span>₩</span><input disabled={busy} aria-label="매입처 최종 낱개단가" aria-invalid={!valid} aria-describedby={!valid ? 'supplier-price-validation' : undefined} inputMode="decimal" onChange={event => setPriceText(event.target.value)} type="text" value={priceText} /><div><button disabled={busy} aria-label="단가 100원 내리기" onClick={() => stepPrice(-100)} type="button">−</button><button disabled={busy} aria-label="단가 100원 올리기" onClick={() => stepPrice(100)} type="button">＋</button></div></div></label>
    {!valid && <p id="supplier-price-validation" className="supplier-field-error">단가는 0보다 크고 100조 원 미만이어야 합니다. 소수점 넷째 자리까지 입력할 수 있습니다.</p>}
    <div className="supplier-price-metadata"><label>변경사유<select disabled={busy} aria-label="변경사유" onChange={event => setReason(event.target.value)} value={reason}><option value="">선택하지 않아도 저장할 수 있습니다</option>{reasons.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label><label>변경일시<input readOnly value={changedAt} /></label></div>
    <div className={valid ? 'supplier-price-result' : 'supplier-price-result invalid'}><PriceRow label={`수정 후 ${amountLabel}`} tone="price-adjusted" value={valid ? signedAmount(after) : '—'} /><PriceRow label="요청 대비 변동" tone={delta === 0 ? 'muted' : delta > 0 ? 'return-value' : 'green'} value={!valid ? '—' : delta === 0 ? '변동 없음' : `${delta > 0 ? '+' : '−'} ${formatCurrency(Math.abs(delta))}`} /></div>
    <p className="supplier-price-help">이 값은 <b>이번 요청의 최종 거래단가</b>입니다. 저장하면 품목 금액과 현재 매입금액에 반영되며, 등록된 기준 매입단가는 변경되지 않습니다.</p>
    <footer><button className="supplier-secondary" disabled={busy} onClick={onClose} type="button">취소</button><button className="supplier-primary" disabled={busy || !valid} onClick={() => { if (valid) void onSave(price, reason) }} type="button">{busy ? '저장 중…' : '최종단가 저장'}</button></footer>
  </section></div>
}

function PriceRow({ label, value, tone = '' }: { label: string; value: string; tone?: string }) {
  return <div className="supplier-modal-row"><span>{label}</span><strong className={tone}>{value}</strong></div>
}
