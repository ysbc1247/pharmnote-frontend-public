import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { api, ApiError } from '../../api/client'
import type { AccountTransferPreviewResponse, CreateAccountTransferRequest, PreviewAccountTransferRequest } from '../../api/generated'
import type { Account, AccountTransfer, UserSummary } from '../../api/types'
import { useApiPagedQuery } from '../../api/useApiPagedQuery'
import { useAuth } from '../../auth/authContextState'
import { AuditActionDialog } from '../../shared/AuditActionDialog'
import { QueryState } from '../../shared/QueryState'
import { formatCurrency, formatDateTime } from '../../shared/format'
import { useScopedOperation } from '../../shared/useScopedOperation'

interface TransferProps {
  account: Account
  salesUsers: Pick<UserSummary, 'id' | 'displayName' | 'status'>[]
  onReload: () => Promise<void>
  onComplete?: () => void
  onBusyChange?: (busy: boolean) => void
}
type ValidTransferPreview = Required<AccountTransferPreviewResponse>

export function AccountTransferPanel(props: TransferProps) {
  const { session, tenantSubdomain } = useAuth()
  const scope = `${session?.user.id}:${tenantSubdomain}:${props.account.id}`
  return <TransferWorkspace key={scope} {...props} scope={scope} />
}

function TransferWorkspace({ account, salesUsers, onReload, onComplete, onBusyChange, scope }: TransferProps & { scope: string }) {
  const { requestContext } = useAuth()
  const operation = useScopedOperation(scope)
  const candidates = salesUsers.filter(user => user.id !== account.ownerUserId && (user.status === undefined || user.status === 'active'))
  const usersById = useMemo(() => new Map(salesUsers.map(user => [user.id, user])), [salesUsers])
  const [toOwnerUserId, setToOwnerUserId] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [preview, setPreview] = useState<ValidTransferPreview | null>(null)
  const pendingRef = useRef<CreateAccountTransferRequest | null>(null)
  const [pending, setPending] = useState<CreateAccountTransferRequest | null>(null)
  useEffect(() => { onBusyChange?.(saving || preview !== null); return () => onBusyChange?.(false) }, [onBusyChange, saving, preview])

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!requestContext || !candidates.some(user => user.id === toOwnerUserId)) return
    const active = operation.begin()
    if (!active) return
    setSaving(true)
    setError(null)
    try {
      const body: PreviewAccountTransferRequest = { accountId: account.id, toOwnerUserId }
      const response = await api.post<AccountTransferPreviewResponse, PreviewAccountTransferRequest>('/api/v1/account-transfers/preview', requestContext, body)
      if (!active.isCurrent()) return
      if (!validPreview(response.data) || response.data.accountId !== body.accountId || response.data.toOwnerUserId !== body.toOwnerUserId) {
        throw new Error('이관 영향을 확인하지 못했습니다. 다시 확인해 주세요.')
      }
      setPreview(response.data)
    } catch (caught) {
      if (active.isCurrent()) setError(caught instanceof Error ? caught.message : '이관 영향을 확인하지 못했습니다.')
    } finally {
      if (active.isCurrent()) setSaving(false)
      active.finish()
    }
  }

  const confirmTransfer = async (reason: string) => {
    if (!requestContext || !preview?.canTransfer || !validPreview(preview)) return
    const active = operation.begin()
    if (!active) return
    const body = pendingRef.current ?? {
      accountId: preview.accountId, toOwnerUserId: preview.toOwnerUserId,
      versionToken: preview.versionToken, reason: reason.trim(), idempotencyKey: crypto.randomUUID(),
    }
    pendingRef.current = body
    setPending(body)
    setSaving(true)
    setError(null)
    try {
      await api.post<AccountTransfer, CreateAccountTransferRequest>('/api/v1/account-transfers', requestContext, body, { idempotencyKey: body.idempotencyKey })
      if (!active.isCurrent()) return
      setPreview(null)
      pendingRef.current = null
      setPending(null)
      await onReload()
      if (active.isCurrent()) onComplete?.()
    } catch (caught) {
      if (!active.isCurrent()) return
      if (caught instanceof ApiError && caught.status >= 400 && caught.status < 500) {
        pendingRef.current = null
        setPending(null)
        setPreview(current => current && { ...current, canTransfer: false })
        setError(`${caught.message} 창을 닫고 최신 이관 영향을 다시 확인해 주세요.`)
      } else {
        setError('처리 결과를 확인하지 못했습니다. 입력한 사유와 같은 요청으로 다시 확인해 주세요.')
      }
    } finally {
      if (active.isCurrent()) setSaving(false)
      active.finish()
    }
  }

  function cancelPreview() {
    if (saving) return
    const uncertain = pendingRef.current !== null
    pendingRef.current = null
    setPending(null)
    setPreview(null)
    setError(null)
    if (uncertain) void onReload()
  }

  return <div className="account-transfer-stack">
    <form className="account-admin-form" onSubmit={submit}>
      <div className="form-intro"><h3>담당자 이관</h3><p>현재 미수금, 예정 방문과 열린 주문을 새 담당자에게 넘깁니다. 과거 거래의 담당자는 유지됩니다.</p></div>
      <dl className="transfer-summary"><div><dt>현재 담당자</dt><dd>{usersById.get(account.ownerUserId)?.displayName ?? '담당자 정보 없음'}</dd></div><div><dt>현재 미수금</dt><dd>{formatCurrency(account.currentReceivableBalance)}</dd></div></dl>
      <label>새 담당자<select required disabled={saving || preview !== null} value={toOwnerUserId} onChange={event => setToOwnerUserId(event.target.value)}><option value="">담당자 선택</option>{candidates.map(user => <option key={user.id} value={user.id}>{user.displayName}</option>)}</select></label>
      {candidates.length === 0 && <p className="inline-notice">이관할 수 있는 활성 영업 담당자가 없습니다.</p>}
      {error && !preview && <div className="form-error" role="alert">{error}</div>}
      <button className="primary-button" disabled={saving || !toOwnerUserId || preview !== null} type="submit">{saving ? '확인 중…' : '이관 영향 확인'}</button>
    </form>
    <AuditActionDialog busy={saving} lockedReason={pending?.reason} confirmDisabled={!preview?.canTransfer} confirmLabel={pending ? '같은 요청 다시 확인' : '담당자 이관 확정'} danger={!preview?.canTransfer} description="이관 대상을 확인하고 변경 사유를 입력해 주세요." error={error} onCancel={cancelPreview} onConfirm={confirmTransfer} open={preview !== null} title={`${account.name} 담당자 이관`}>
      {preview && <dl className="impact-summary">
        <div><dt>현재 담당자</dt><dd>{usersById.get(preview.fromOwnerUserId)?.displayName ?? '담당자 정보 없음'}</dd></div>
        <div><dt>새 담당자</dt><dd>{usersById.get(preview.toOwnerUserId)?.displayName ?? '담당자 정보 없음'}</dd></div>
        <div><dt>현재 미수금</dt><dd>{formatCurrency(preview.receivableBalance)}</dd></div>
        <div><dt>예정 방문</dt><dd>{preview.scheduledVisitCount}건</dd></div><div><dt>열린 주문</dt><dd>{preview.openOrderCount}건</dd></div>
        <div><dt>진행 중 방문</dt><dd>{preview.activeVisit ? '있음' : '없음'}</dd></div>
        {preview.blockers.map(blocker => <div className="full" key={blocker}><dt>이관 불가 사유</dt><dd>{blockerLabel(blocker)}</dd></div>)}
      </dl>}
    </AuditActionDialog>
  </div>
}

export function AccountTransferHistory({ accountId, usersById }: { accountId: string; usersById: Map<string, Pick<UserSummary, 'id' | 'displayName'>> }) {
  const history = useApiPagedQuery<AccountTransfer>(`/api/v1/account-transfers?accountId=${accountId}`)
  return <div className="account-transfer-history">
    <QueryState correlationId={history.correlationId} empty={!history.loading && !history.error && !history.data?.length} emptyTitle="이관 이력이 없습니다." error={history.error} loading={history.loading} onRetry={history.reload} />
    {!!history.data?.length && <div className="account-table-scroll"><table><thead><tr><th>이관 일시</th><th>이전 담당자</th><th>새 담당자</th><th className="numeric">미수금 스냅샷</th><th>사유</th><th>처리자</th></tr></thead><tbody>{history.data.map(transfer => <tr key={transfer.id}><td>{formatDateTime(transfer.transferredAt)}</td><td>{usersById.get(transfer.fromOwnerUserId)?.displayName ?? '담당자 정보 없음'}</td><td>{usersById.get(transfer.toOwnerUserId)?.displayName ?? '담당자 정보 없음'}</td><td className="numeric">{formatCurrency(transfer.receivableBalanceSnapshot)}</td><td>{transfer.reason ?? '—'}</td><td>{usersById.get(transfer.transferredByUserId)?.displayName ?? '처리자 정보 없음'}</td></tr>)}</tbody></table></div>}
  </div>
}

function validPreview(value: AccountTransferPreviewResponse): value is ValidTransferPreview {
  return Boolean(value && typeof value.accountId === 'string' && typeof value.fromOwnerUserId === 'string'
    && typeof value.toOwnerUserId === 'string' && typeof value.versionToken === 'string' && /^[a-f0-9]{64}$/.test(value.versionToken)
    && Number.isFinite(value.receivableBalance)
    && typeof value.scheduledVisitCount === 'number' && Number.isInteger(value.scheduledVisitCount) && value.scheduledVisitCount >= 0
    && typeof value.openOrderCount === 'number' && Number.isInteger(value.openOrderCount) && value.openOrderCount >= 0
    && typeof value.activeVisit === 'boolean' && typeof value.canTransfer === 'boolean'
    && Array.isArray(value.blockers) && value.blockers.every(item => typeof item === 'string'))
}

function blockerLabel(value: string) {
  if (value === 'active_visit') return '진행 중인 방문이 있어 이관할 수 없습니다.'
  if (value === 'same_owner') return '현재 담당자와 다른 담당자를 선택해 주세요.'
  return '현재 상태에서는 이관할 수 없습니다. 최신 정보를 다시 확인해 주세요.'
}
