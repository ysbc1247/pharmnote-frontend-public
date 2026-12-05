import { useState, type FormEvent, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { api, ApiError } from '../../api/client'
import type { ChangeAccountStatusRequest, CreateVisitScheduleRequest } from '../../api/generated'
import type { Account, UserSummary, VisitSchedule } from '../../api/types'
import { useApiPagedQuery } from '../../api/useApiPagedQuery'
import { useAuth } from '../../auth/authContextState'
import { AuditActionDialog } from '../../shared/AuditActionDialog'
import { QueryState } from '../../shared/QueryState'
import { StatusBadge } from '../../shared/StatusBadge'
import { formatDate } from '../../shared/format'
import { useDialogFocus } from '../../shared/useDialogFocus'
import { useScopedOperation } from '../../shared/useScopedOperation'

export function AccountStatusDialog({ account, onClose, onReload }: { account: Account; onClose: () => void; onReload: () => Promise<void> }) {
  const { requestContext, session, tenantSubdomain } = useAuth()
  const [targetStatus] = useState(account.status === 'active' ? 'inactive' : 'active')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const operation = useScopedOperation(`${session?.user.id}:${tenantSubdomain}:${account.id}`)
  async function confirm(reason: string) {
    if (!requestContext) return
    const active = operation.begin()
    if (!active) return
    setBusy(true)
    setError(null)
    try {
      const body: ChangeAccountStatusRequest = { status: targetStatus, reason }
      await api.put<Account, ChangeAccountStatusRequest>(`/api/v1/accounts/${account.id}/status`, requestContext, body)
      if (!active.isCurrent()) return
      await onReload()
      if (active.isCurrent()) onClose()
    } catch (caught) {
      if (active.isCurrent()) setError(caught instanceof Error ? caught.message : '상태를 변경하지 못했습니다.')
    } finally {
      if (active.isCurrent()) setBusy(false)
      active.finish()
    }
  }
  return <AuditActionDialog open title={`${account.name} 상태 변경`} description={targetStatus === 'inactive' ? '비활성화하면 신규 방문·판매·택배요청에서 제외됩니다. 기존 거래와 미수금 이력은 보존됩니다.' : '활성화하면 새로운 방문과 거래에서 선택할 수 있습니다.'} confirmLabel={targetStatus === 'inactive' ? '비활성화' : '활성화'} danger={targetStatus === 'inactive'} busy={busy} error={error} onCancel={onClose} onConfirm={confirm} />
}

export function AccountTransferDrawer({ children, onClose, busy = false }: { children: ReactNode; onClose: () => void; busy?: boolean }) {
  const focus = useDialogFocus<HTMLElement>({ onDismiss: onClose, busy })
  return <div className="account-drawer-overlay" role="presentation"><section {...focus} className="account-product-drawer" role="dialog" aria-modal="true" aria-labelledby="account-transfer-title"><header><h2 id="account-transfer-title">담당자 이관</h2><button disabled={busy} onClick={onClose} aria-label="담당자 이관 닫기" type="button">✕</button></header><div className="account-product-fields">{children}</div></section></div>
}

export function AccountVisitsPanel({ account, usersById }: { account: Account; usersById: Map<string, Pick<UserSummary, 'id' | 'displayName'>> }) {
  const query = useApiPagedQuery<VisitSchedule>(`/api/v1/visit-schedules/accounts/${account.id}`)
  const [creating, setCreating] = useState(false)
  const scheduled = query.data?.some(item => item.status === 'scheduled') ?? false
  return <section className="account-products-card account-visits-card"><header><div><h2>방문 일정</h2><p>같은 거래처에는 예정 일정 한 건만 등록할 수 있습니다.</p></div><button className="account-primary-button" disabled={account.status !== 'active' || scheduled || query.loading || !!query.error} onClick={() => setCreating(true)} type="button">방문 일정 등록</button></header>
    <QueryState correlationId={query.correlationId} loading={query.loading} error={query.error} empty={!query.loading && !query.error && !query.data?.length} emptyTitle="이 거래처의 방문 일정이 없습니다." onRetry={query.reload} />
    {!!query.data?.length && <div className="account-table-scroll"><table><thead><tr><th>방문일</th><th>상태</th><th>메모</th><th>담당자</th><th aria-label="일정 작업" /></tr></thead><tbody>{query.data.map(schedule => <tr key={schedule.id}><td>{formatDate(schedule.scheduledDate)}</td><td><StatusBadge status={schedule.status} /></td><td>{schedule.note ?? '—'}</td><td>{usersById.get(schedule.ownerUserId)?.displayName ?? '담당자 정보 없음'}</td><td><Link to={`/admin/visit-schedules/${schedule.id}`}>일정 열기</Link></td></tr>)}</tbody></table></div>}
    {creating && <AccountVisitEditor account={account} onClose={() => setCreating(false)} onReload={query.reload} />}
  </section>
}

function AccountVisitEditor({ account, onClose, onReload }: { account: Account; onClose: () => void; onReload: () => Promise<void> }) {
  const { requestContext, session, tenantSubdomain } = useAuth()
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: session?.tenant.timezone ?? 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
  const [date, setDate] = useState(today)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [uncertain, setUncertain] = useState(false)
  const focus = useDialogFocus<HTMLFormElement>({ onDismiss: onClose, busy })
  const operation = useScopedOperation(`${session?.user.id}:${tenantSubdomain}:${account.id}`)
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!requestContext || uncertain) return
    const active = operation.begin()
    if (!active) return
    setBusy(true)
    setError(null)
    try {
      const body: CreateVisitScheduleRequest = { accountId: account.id, scheduledDate: date, note: note.trim() || null }
      await api.post<VisitSchedule, CreateVisitScheduleRequest>('/api/v1/visit-schedules', requestContext, body)
      if (!active.isCurrent()) return
      await onReload()
      if (active.isCurrent()) onClose()
    } catch (caught) {
      if (!active.isCurrent()) return
      if (!(caught instanceof ApiError) || caught.status >= 500 || caught.isConflict) {
        setUncertain(true)
        setError('일정이 이미 저장되었을 수 있습니다. 창을 닫고 최신 일정을 확인해 주세요.')
      } else setError(caught.message)
    } finally {
      if (active.isCurrent()) setBusy(false)
      active.finish()
    }
  }
  function close() { if (!busy) { if (uncertain) void onReload(); onClose() } }
  return <div className="account-drawer-overlay" role="presentation"><form {...focus} className="account-product-drawer" role="dialog" aria-modal="true" aria-labelledby="account-visit-title" onSubmit={submit}><header><h2 id="account-visit-title">방문 일정 등록</h2><button disabled={busy} aria-label="방문 일정 등록 닫기" onClick={close} type="button">✕</button></header><div className="account-product-fields"><label>거래처<strong>{account.name}</strong></label><label>방문일<input type="date" required min={today} disabled={busy || uncertain} value={date} onChange={event => setDate(event.target.value)} /></label><label>메모<textarea rows={4} maxLength={2000} disabled={busy || uncertain} value={note} onChange={event => setNote(event.target.value)} /></label>{error && <div role="alert" className="form-error">{error}</div>}</div><footer><button className="secondary-button" disabled={busy} onClick={close} type="button">취소</button><button className="primary-button small" disabled={busy || uncertain || !date} type="submit">{busy ? '저장 중…' : '일정 등록'}</button></footer></form></div>
}
