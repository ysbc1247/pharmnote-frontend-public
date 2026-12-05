import { useEffect, useRef, useState } from 'react'
import { ApiError } from '../api/client'
import type { ApplySupplierPaymentInput, SupplierPayableAccount, SupplierPaymentApplicationResult } from '../api/types'
import { useAuth } from '../auth/authContextState'
import { formatCurrency, formatNumber } from '../shared/format'
import { useDialogFocus } from '../shared/useDialogFocus'
import { applySupplierPayment } from './supplierWorkspaceApi'
import './supplierPayment.css'

type Step = 'input' | 'confirm' | 'busy' | 'done' | 'error'
type ReviewedPayment = { body: ApplySupplierPaymentInput; account: SupplierPayableAccount }
type PaymentModalProps = { account: SupplierPayableAccount; accountLoading?: boolean; accountReadError?: string | null; onClose: () => void; onSaved: () => Promise<void>; onViewPayments: () => void }

export function SupplierPaymentModal(props: PaymentModalProps) {
  const { requestContext, session } = useAuth()
  return <PaymentWorkspace key={`${requestContext?.tenantSubdomain}:${session?.user.id}:${props.account.id}`} {...props} />
}

function PaymentWorkspace({ account, accountLoading = false, accountReadError = null, onClose, onSaved, onViewPayments }: PaymentModalProps) {
  const { requestContext, session } = useAuth()
  const timeZone = session?.tenant.timezone ?? 'Asia/Seoul'
  const today = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
  const [paymentDate, setPaymentDate] = useState(today)
  const [amountText, setAmountText] = useState('')
  const [method, setMethod] = useState('bank_transfer')
  const [reference, setReference] = useState('')
  const [memo, setMemo] = useState('')
  const [step, setStep] = useState<Step>('input')
  const [reviewed, setReviewed] = useState<ReviewedPayment | null>(null)
  const [result, setResult] = useState<SupplierPaymentApplicationResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [inquiryCode, setInquiryCode] = useState<string | null>(null)
  const [reloadError, setReloadError] = useState(false)
  const retry = useRef({ fingerprint: '', key: '' })
  const pending = useRef(false)
  const active = useRef(false)
  const identity = `${requestContext?.tenantSubdomain}:${session?.user.id}:${account.id}`
  const currentIdentity = useRef(identity)
  currentIdentity.current = identity
  const callbacks = useRef({ onSaved })
  callbacks.current = { onSaved }
  useEffect(() => { active.current = true; return () => { active.current = false } }, [])
  const busy = step === 'busy'
  const dismiss = () => { if (!pending.current) onClose() }
  const focus = useDialogFocus<HTMLElement>({ onDismiss: dismiss, busy })
  useEffect(() => {
    const target = error ? focus.ref.current?.querySelector<HTMLElement>('[role="alert"]') : busy ? focus.ref.current : focus.ref.current?.querySelector<HTMLElement>('[data-stage-heading]')
    target?.focus()
  }, [step, error, busy, focus.ref])
  const amount = Number(amountText)
  const validAmount = /^\d+$/.test(amountText) && Number.isSafeInteger(amount) && amount > 0
  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(paymentDate) && Number.isFinite(Date.parse(`${paymentDate}T00:00:00Z`)) && new Date(`${paymentDate}T00:00:00Z`).toISOString().slice(0, 10) === paymentDate && paymentDate <= today
  const canReview = validAmount && validDate && Boolean(method) && !pending.current && !accountLoading && !accountReadError
  const shownAccount = reviewed && step !== 'input' ? reviewed.account : account
  const shownAmount = reviewed && step !== 'input' ? reviewed.body.cashAmount : validAmount ? amount : 0
  const decrease = Math.min(shownAccount.currentReceivableAmount, shownAmount)
  const newAdvance = Math.max(0, shownAmount - shownAccount.currentReceivableAmount)
  const after = Math.max(0, shownAccount.currentReceivableAmount - shownAmount)
  const advanceAfter = shownAccount.availableAdvanceAmount + newAdvance

  const review = () => {
    if (!canReview || !requestContext) return
    const command = { expectedPayableVersion: account.versionToken, advancePaymentIdsInSelectionOrder: [], targetLedgerIdsInSelectionOrder: [], cashAmount: amount, paymentDate, paymentMethodCode: method, referenceText: reference.trim() || null, memo: memo.trim() || null }
    const fingerprint = JSON.stringify([identity, command])
    if (retry.current.fingerprint !== fingerprint) retry.current = { fingerprint, key: crypto.randomUUID() }
    setReviewed({ account: { ...account }, body: { ...command, idempotencyKey: retry.current.key } })
    setError(null); setInquiryCode(null); setStep('confirm')
  }
  const save = async () => {
    if (!requestContext || !reviewed || pending.current) return
    const startedIdentity = identity
    const current = () => active.current && currentIdentity.current === startedIdentity
    pending.current = true; setStep('busy'); setError(null); setInquiryCode(null)
    try {
      const response = await applySupplierPayment(requestContext, reviewed.account.id, reviewed.body)
      if (!current()) return
      if (!response.data?.cashSupplierPaymentId || ![response.data.currentReceivableAmount, response.data.availableAdvanceAmount, response.data.appliedAmount, response.data.unappliedCashAmount].every(Number.isFinite)) {
        throw new Error('Saved payment receipt is incomplete')
      }
      setResult(response.data); setInquiryCode(response.correlationId); setStep('done')
      // The saved receipt is independent of refreshing the account and its lists.
      void callbacks.current.onSaved().catch(() => { if (current()) setReloadError(true) })
    } catch (caught) {
      if (!current()) return
      setError(caught instanceof ApiError ? caught.message : '응답을 받지 못했습니다. 같은 내용으로 처리결과를 다시 확인해 주세요.')
      setInquiryCode(caught instanceof ApiError ? caught.correlationId ?? null : null)
      setStep('error')
    } finally { pending.current = false }
  }
  const amountButton = (next: number) => setAmountText(String(Math.min(Number.MAX_SAFE_INTEGER, Math.max(0, next))))
  const summary = <div className="supplier-payment-summary"><Row label="수금 전 미수금" value={formatCurrency(shownAccount.currentReceivableAmount)} /><Row label="이번 수금액" tone="green" value={`+ ${formatCurrency(shownAmount)}`} /><Row label="미수금 감소액" tone="green" value={`− ${formatCurrency(result?.appliedAmount ?? decrease)}`} /><Row label={result ? '신규 선수금' : '신규 선수금 예정액'} tone="blue" value={formatCurrency(result?.unappliedCashAmount ?? newAdvance)} /><hr /><Row label="수금 후 미수금" strong value={formatCurrency(result?.currentReceivableAmount ?? after)} /><Row label="수금 후 사용가능 선수금" strong tone="blue" value={formatCurrency(result?.availableAdvanceAmount ?? advanceAfter)} /></div>
  const sectionClass = step === 'input' ? 'supplier-modal supplier-payment-modal' : `supplier-payment-state ${step}`

  return <div className="supplier-modal-backdrop"><section {...focus} tabIndex={-1} role="dialog" aria-modal="true" aria-busy={busy} aria-labelledby="supplier-payment-title" className={`${sectionClass} supplier-payment-audit`} onKeyDown={event => {
    if (event.key === 'Tab' && busy) { event.preventDefault(); return }
    const target = event.target
    const staticFocus = target instanceof HTMLElement && target.tabIndex === -1 && (['alert', 'dialog'].includes(target.getAttribute('role') ?? '') || target.hasAttribute('data-stage-heading'))
    if (event.key === 'Tab' && staticFocus) {
      event.preventDefault()
      const controls = [...(focus.ref.current?.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled)') ?? [])]
      ;(event.shiftKey ? controls.at(-1) : controls[0])?.focus()
      return
    }
    focus.onKeyDown(event)
  }}>
    {step === 'input' && <>
      <header><div><strong id="supplier-payment-title" data-stage-heading tabIndex={-1}>수금 입력</strong><span>{session?.tenant.name ?? '소속 회사'} · {account.responsibleUserName ?? '담당자'} · 담당자 총잔액에 반영</span></div><button aria-label="수금 입력 닫기" onClick={dismiss} type="button">×</button></header>
      <div className="supplier-payment-current"><Metric label="현재 미수금" value={formatCurrency(account.currentReceivableAmount)} /><Metric label="현재 사용가능 선수금" value={formatCurrency(account.availableAdvanceAmount)} /></div>
      {accountLoading && <p className="supplier-info-note" role="status">최신 미수금을 확인하고 있습니다.</p>}{accountReadError && <p className="supplier-warning-note" role="alert">{accountReadError} 최신 미수금을 확인한 뒤 수금 내용을 검토해 주세요.</p>}
      {account.currentReceivableAmount === 0 && <p className="supplier-info-note">현재 받을 미수금이 없습니다. 새 수금액은 사용가능 선수금으로 저장됩니다.</p>}
      <div className="supplier-modal-grid supplier-payment-fields">
        <label>수금일 <b>*</b><input aria-label="수금일" type="date" max={today} value={paymentDate} onChange={event => setPaymentDate(event.target.value)} />{!validDate && <em>미래가 아닌 수금일을 선택해 주세요.</em>}</label>
        <fieldset><legend>수금방법 <b>*</b></legend><div>{[['cash', '현금'], ['bank_transfer', '계좌이체'], ['card', '카드'], ['other', '기타']].map(([value, label]) => <button aria-pressed={method === value} className={method === value ? 'active' : ''} key={value} onClick={() => setMethod(value)} type="button">{label}</button>)}</div></fieldset>
        <label className="full supplier-payment-amount">이번 수금액 <b>*</b><small>수금액(입금받은 금액)</small><input aria-label="이번 수금액" min="1" step="1" type="number" value={amountText} onChange={event => setAmountText(event.target.value)} /><div>{[100_000, 500_000, 1_000_000].map(value => <button key={value} onClick={() => amountButton((validAmount ? amount : 0) + value)} type="button">+{formatNumber(value)}</button>)}<button onClick={() => amountButton((validAmount ? amount : 0) - 100_000)} type="button">−100,000</button><button onClick={() => amountButton(account.currentReceivableAmount)} type="button">미수금 전액</button><button onClick={() => setAmountText('')} type="button">지우기</button></div>{!validAmount && <em>수금액은 0보다 큰 원 단위 정수로 입력해 주세요.</em>}</label>
        <label>입금 참조<input value={reference} maxLength={200} onChange={event => setReference(event.target.value)} placeholder="예: 입금자명 · 은행 메모" /></label><label>메모<input value={memo} maxLength={500} onChange={event => setMemo(event.target.value)} placeholder="선택" /></label>
      </div>{summary}{newAdvance > 0 && <p className="supplier-warning-note">남은 <b>{formatCurrency(newAdvance)}</b>은 사용가능 선수금으로 저장되며 특정 매입과 상계하지 않습니다.</p>}
      <footer><button className="supplier-secondary" onClick={dismiss} type="button">취소</button><button className="supplier-primary" disabled={!canReview} onClick={review} type="button">수금 처리</button></footer>
    </>}
    {step === 'confirm' && <><strong id="supplier-payment-title" data-stage-heading tabIndex={-1}>수금을 반영할까요?</strong><small>{session?.tenant.name ?? '소속 회사'} · {shownAccount.responsibleUserName ?? '담당자'}</small><div className="supplier-payment-confirm"><Row label="담당자" value={shownAccount.responsibleUserName ?? '담당자'} /><Row label="수금일" value={reviewed?.body.paymentDate ?? ''} /><Row label="수금액" strong tone="green" value={`+ ${formatCurrency(shownAmount)}`} /><Row label="수금방법" value={methodLabel(reviewed?.body.paymentMethodCode ?? '')} /><Row label="입금 참조" value={reviewed?.body.referenceText ?? '—'} /><Row label="메모" value={reviewed?.body.memo ?? '—'} /></div>{summary}<p className="supplier-warning-note">수금 반영 후에는 이 화면에서 수정하거나 삭제할 수 없습니다. 잘못 처리한 경우 본사 관리자가 정정해야 합니다. 수금은 특정 매입건에 배분하지 않고 담당자 총잔액에 반영됩니다.</p><footer><button className="supplier-secondary" onClick={() => setStep('input')} type="button">입력 내용 수정</button><button className="supplier-primary" onClick={() => void save()} type="button">수금 처리</button></footer></>}
    {step === 'busy' && <><span className="supplier-payment-spinner" /><strong id="supplier-payment-title">수금을 처리하는 중입니다</strong><p>처리 결과를 확인하고 있습니다.</p><button disabled type="button">처리 중…</button></>}
    {step === 'done' && <><span className="supplier-payment-check">✓</span><strong id="supplier-payment-title" data-stage-heading tabIndex={-1}>수금이 반영되었습니다</strong><small>{result?.cashSupplierPaymentNo ?? '수금번호 확인 필요'}</small><p>수금일 {reviewed?.body.paymentDate} · {formatCurrency(shownAmount)}</p><div>{summary}</div>{reloadError && <p role="alert">수금은 반영되었지만 최신 목록을 불러오지 못했습니다. 담당자 내역에서 다시 조회해 주세요.</p>}<footer><button className="supplier-secondary" onClick={dismiss} type="button">담당자 내역 보기</button><button className="supplier-primary" onClick={onViewPayments} type="button">수금 상세 보기</button></footer>{inquiryCode && <small className="supplier-payment-inquiry">문의 코드 {inquiryCode}</small>}</>}
    {step === 'error' && <><strong id="supplier-payment-title" data-stage-heading tabIndex={-1}>수금 입력 오류</strong><small>{shownAccount.responsibleUserName ?? '담당자'} · 담당자 총잔액 반영</small><div className="supplier-payment-error" role="alert" tabIndex={-1}><b>{error}</b>{inquiryCode && <span>문의 코드 {inquiryCode}</span>}<span>처리결과 다시 조회는 확인한 날짜와 금액을 그대로 사용합니다. 내용을 바꾸려면 최신 내역을 확인한 뒤 다시 검토해 주세요.</span></div><footer><button className="supplier-secondary" onClick={() => { setStep('input'); setError(null); void callbacks.current.onSaved().catch(() => { if (active.current && currentIdentity.current === identity) setReloadError(true) }) }} type="button">입력 내용 확인</button><button className="supplier-primary" onClick={() => void save()} type="button">처리결과 다시 조회</button></footer></>}
  </section></div>
}

function Row({ label, value, strong = false, tone = '' }: { label: string; value: string; strong?: boolean; tone?: string }) { return <div><span>{label}</span>{strong ? <strong className={tone}>{value}</strong> : <b className={tone}>{value}</b>}</div> }
function Metric({ label, value }: { label: string; value: string }) { return <div><span>{label}</span><strong>{value}</strong></div> }
function methodLabel(code: string) { return ({ cash: '현금', bank_transfer: '계좌이체', card: '카드', other: '기타' } as Record<string, string>)[code] ?? '방법 기록 없음' }
