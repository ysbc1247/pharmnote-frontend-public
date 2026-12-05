import { useEffect, useRef, useState } from 'react'
import { ApiError } from '../api/client'
import type { ReverseSupplierPaymentRequest, SupplierPaymentReversalResultDto } from '../api/generated'
import type { SupplierPayableAccount, SupplierPayment } from '../api/types'
import { useAuth } from '../auth/authContextState'
import { formatCurrency } from '../shared/format'
import { useDialogFocus } from '../shared/useDialogFocus'
import { useScopedOperation } from '../shared/useScopedOperation'
import { reverseSupplierPayment } from './supplierWorkspaceApi'

export function SupplierPaymentReversalDialog(props: { account: SupplierPayableAccount; payment: SupplierPayment; onClose: () => void; onSaved: () => void | Promise<void> }) {
  const { requestContext, session } = useAuth()
  return <ReversalWorkspace key={`${requestContext?.tenantSubdomain}:${session?.user.id}:${props.account.id}:${props.payment.id}`} {...props} />
}

function ReversalWorkspace({ account, payment, onClose, onSaved }: { account: SupplierPayableAccount; payment: SupplierPayment; onClose: () => void; onSaved: () => void | Promise<void> }) {
  const { requestContext, session, hasRole } = useAuth()
  const operation = useScopedOperation(`${requestContext?.tenantSubdomain}:${session?.user.id}:${account.id}:${payment.id}`)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [receipt, setReceipt] = useState<SupplierPaymentReversalResultDto | null>(null)
  const [refreshError, setRefreshError] = useState(false)
  const frozen = useRef<ReverseSupplierPaymentRequest | null>(null)
  const savedCallback = useRef(onSaved)
  savedCallback.current = onSaved
  const { ref, onKeyDown } = useDialogFocus<HTMLElement>({ busy, onDismiss: onClose })
  useEffect(() => { if (receipt || error) ref.current?.querySelector<HTMLElement>(receipt ? 'h2' : '[role="alert"]')?.focus() }, [receipt, error, ref])
  const canReverse = hasRole('admin') && payment.status === 'posted' && !payment.reversalOfSupplierPaymentId
  const submit = async () => {
    if (!requestContext || !canReverse || !reason.trim() || receipt) return
    const job = operation.begin()
    if (!job) return
    const command = frozen.current ?? { expectedPayableVersion: account.versionToken, reason: reason.trim(), idempotencyKey: crypto.randomUUID() }
    frozen.current = command
    setBusy(true); setError(null)
    try {
      const result = await reverseSupplierPayment(requestContext, account.id, payment.id, command)
      if (!job.isCurrent()) return
      if (result.data.originalSupplierPaymentId !== payment.id || !result.data.reversalSupplierPaymentId
        || typeof result.data.balanceAfter !== 'number' || !Number.isFinite(result.data.balanceAfter)
        || typeof result.data.reversedAmount !== 'number' || !Number.isFinite(result.data.reversedAmount)) {
        setError('정정 결과를 확인하지 못했습니다. 같은 요청으로 처리결과를 다시 확인해 주세요.')
        return
      }
      setReceipt(result.data)
      try { await savedCallback.current() } catch { if (job.isCurrent()) setRefreshError(true) }
    } catch (caught) {
      if (job.isCurrent()) setError(caught instanceof ApiError ? `${caught.message}${caught.correlationId ? ` · 문의 코드 ${caught.correlationId}` : ''}` : '응답을 받지 못했습니다. 같은 요청으로 처리결과를 다시 확인해 주세요.')
    } finally {
      job.finish()
      if (job.isCurrent()) setBusy(false)
    }
  }
  return <div className="dialog-backdrop"><section aria-labelledby="payment-reversal-title" aria-modal="true" className="payment-reversal-dialog" ref={ref} role="dialog" tabIndex={-1} onKeyDown={event => {
    if (busy && (event.key === 'Tab' || event.key === 'Escape')) { event.preventDefault(); event.stopPropagation(); return }
    if (event.key === 'Tab' && (event.target === ref.current || (event.target as HTMLElement).tabIndex === -1)) {
      const controls = [...(ref.current?.querySelectorAll<HTMLElement>('button:not(:disabled),textarea') ?? [])]
      event.preventDefault(); (event.shiftKey ? controls.at(-1) : controls[0])?.focus(); return
    }
    onKeyDown(event)
  }}><h2 id="payment-reversal-title" tabIndex={-1}>{receipt ? '수금 정정이 반영되었습니다' : '수금 정정 확인'}</h2>
    {receipt ? <><p>원 수금 기록을 보존하고 {formatCurrency(receipt.reversedAmount!)}의 반대효과를 추가했습니다.</p><p>정정 후 매입채무 <strong>{formatCurrency(Math.max(receipt.balanceAfter!, 0))}</strong> · 사용가능 선수금 <strong>{formatCurrency(Math.max(-receipt.balanceAfter!, 0))}</strong></p>{refreshError && <p role="alert">정정은 완료되었으나 최신 내역을 불러오지 못했습니다. 내역을 새로 조회해 주세요.</p>}</> : <><p><strong>{account.supplierName} · {account.responsibleUserName}</strong><br />{payment.paymentNo} · {formatCurrency(payment.paymentAmount)}</p><p>원 수금을 삭제하지 않고 별도 정정 기록을 추가합니다. 새 수금은 등록되지 않으며, 해당 수금의 잔액 효과가 취소됩니다.</p><label>정정 사유<textarea maxLength={500} onChange={event => setReason(event.target.value)} readOnly={frozen.current != null} value={reason} /></label>{error && <p className="form-error" role="alert" tabIndex={-1}>{error}</p>}{frozen.current && <p>재확인은 처음 검토한 사유와 계정 버전으로 같은 요청을 보냅니다. 최신 내역을 기준으로 다시 검토하려면 닫은 뒤 정정 화면을 다시 열어 주세요.</p>}</>}
    <footer><button className="secondary-button" disabled={busy} onClick={onClose} type="button">{receipt ? '완료' : '취소'}</button>{!receipt && <button className="danger-button" disabled={busy || !canReverse || !reason.trim()} onClick={() => void submit()} type="button">{busy ? '처리 중…' : frozen.current ? '같은 요청으로 다시 확인' : '수금 정정'}</button>}</footer>
  </section></div>
}
