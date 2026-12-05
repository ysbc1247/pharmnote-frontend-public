import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { api, ApiError } from '../api/client'
import type {
  BulkCreateVisitSchedulesRequest,
  CancelVisitScheduleRequest,
  CreateVisitScheduleRequest,
  UpdateVisitScheduleRequest,
} from '../api/generated'
import type { Account, UserSummary, VisitSchedule } from '../api/types'
import { useApiQuery } from '../api/useApiQuery'
import { useApiPagedQuery } from '../api/useApiPagedQuery'
import { useAuth } from '../auth/authContextState'
import { AuditActionDialog } from '../shared/AuditActionDialog'
import { PageHeader } from '../shared/PageHeader'
import { QueryState } from '../shared/QueryState'
import { StatusBadge } from '../shared/StatusBadge'
import '../styles/source-parity.css'
import { formatDate, formatDateTime } from '../shared/format'

type CalendarView = 'list' | 'month' | 'week' | 'day'
type ScheduleAction = 'cancel' | 'complete' | 'bulk' | null

export function SchedulesPage() {
  const { hasRole, requestContext } = useAuth()
  const navigate = useNavigate()
  const { resourceId } = useParams()
  const [searchParams, setSearchParams] = useSearchParams()
  const view = calendarView(searchParams.get('view'))
  const focusDate = validDate(searchParams.get('date')) ?? today()
  const search = searchParams.get('search') ?? ''
  const fromDate = validDate(searchParams.get('from'))
  const toDate = validDate(searchParams.get('to'))
  const listPage = Math.max(1, Number(searchParams.get('page')) || 1)
  const statusFilter = searchParams.get('status') ?? 'all'
  const ownerFilter = searchParams.get('owner') ?? 'all'
  const action = scheduleAction(searchParams.get('action'))
  const selectedId = resourceId && resourceId !== 'new' ? resourceId : null
  const creating = resourceId === 'new'
  const range = useMemo(() => calendarRange(view, focusDate), [focusDate, view])
  const scheduleFilters = new URLSearchParams()
  if (fromDate || view !== 'list') scheduleFilters.set('fromDate', fromDate ?? range.from)
  if (toDate || view !== 'list') scheduleFilters.set('toDate', toDate ?? range.to)
  if (statusFilter !== 'all') scheduleFilters.set('status', statusFilter)
  if (ownerFilter !== 'all') scheduleFilters.set('ownerUserId', ownerFilter)
  const schedulePath = `/api/v1/visit-schedules?${scheduleFilters}`
  const schedulesQuery = useApiPagedQuery<VisitSchedule>(schedulePath)
  const detailQuery = useApiQuery<VisitSchedule>(selectedId ? `/api/v1/visit-schedules/${selectedId}` : null)
  const accountsQuery = useApiPagedQuery<Account>('/api/v1/accounts?size=100')
  const usersQuery = useApiPagedQuery<UserSummary>(hasRole('admin') ? '/api/v1/users?size=100' : null)
  const [accountId, setAccountId] = useState('')
  const [scheduledDate, setScheduledDate] = useState(focusDate)
  const [note, setNote] = useState('')
  const [bulkDate, setBulkDate] = useState(focusDate)
  const [bulkAccountIds, setBulkAccountIds] = useState<string[]>([])
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const schedules = schedulesQuery.data ?? []
  const selected = detailQuery.data ?? schedules.find((item) => item.id === selectedId)
  const accountsById = useMemo(() => new Map((accountsQuery.data ?? []).map((account) => [account.id, account])), [accountsQuery.data])
  const owners = useMemo(() => (usersQuery.data ?? []).filter((user) => (user.roles ?? [user.role]).includes('sales_rep')), [usersQuery.data])
  const ownersById = useMemo(() => new Map(owners.map((owner) => [owner.id, owner])), [owners])
  const visibleSchedules = schedules.filter((schedule) => {
    const account = accountsById.get(schedule.accountId)
    const owner = ownersById.get(schedule.ownerUserId)
    const needle = search.trim().toLocaleLowerCase('ko-KR')
    return !needle || [account?.name, account?.code, owner?.displayName, schedule.note].some((value) => value?.toLocaleLowerCase('ko-KR').includes(needle))
  })
  const listPages = Math.max(1, Math.ceil(visibleSchedules.length / 5))
  const currentPage = Math.min(listPage, listPages)
  const shownSchedules = visibleSchedules.slice((currentPage - 1) * 5, currentPage * 5)

  useEffect(() => {
    if (creating) {
      setAccountId(accountsQuery.data?.[0]?.id ?? '')
      setScheduledDate(focusDate)
      setNote('')
      setFormError(null)
      return
    }
    if (!selected) return
    setAccountId(selected.accountId)
    setScheduledDate(selected.scheduledDate)
    setNote(selected.note ?? '')
    setFormError(null)
  }, [accountsQuery.data, creating, focusDate, selected])

  const reload = async () => {
    await Promise.all([schedulesQuery.reload(), detailQuery.reload()])
  }

  const createSchedule = async (event: FormEvent) => {
    event.preventDefault()
    if (!requestContext) return
    await run(async () => {
      const body: CreateVisitScheduleRequest = { accountId, scheduledDate, note: note.trim() || null }
      const response = await api.post<VisitSchedule, CreateVisitScheduleRequest>('/api/v1/visit-schedules', requestContext, body, { idempotencyKey: crypto.randomUUID() })
      await schedulesQuery.reload()
      navigate(`/admin/visit-schedules/${response.data.id}?date=${scheduledDate}`, { replace: true })
    })
  }

  const updateSchedule = async (event: FormEvent) => {
    event.preventDefault()
    if (!requestContext || !selected) return
    await run(async () => {
      const body: UpdateVisitScheduleRequest = { scheduledDate, note: note.trim() || null }
      await api.put<VisitSchedule, UpdateVisitScheduleRequest>(`/api/v1/visit-schedules/${selected.id}`, requestContext, body)
      await reload()
      updateParam('edit', null, true)
    })
  }

  const performAction = async (reason: string) => {
    if (!requestContext || !action) return
    if (action === 'bulk') {
      await run(async () => {
        const body: BulkCreateVisitSchedulesRequest = {
          items: bulkAccountIds.map((bulkAccountId) => ({ accountId: bulkAccountId, scheduledDate: bulkDate, note: reason })),
        }
        await api.post<VisitSchedule[], BulkCreateVisitSchedulesRequest>('/api/v1/visit-schedules/bulk', requestContext, body, { idempotencyKey: crypto.randomUUID() })
        setBulkAccountIds([])
        await schedulesQuery.reload()
        const next = new URLSearchParams(searchParams)
        next.delete('action')
        next.set('date', bulkDate)
        setSearchParams(next, { replace: true })
      })
      return
    }
    if (!selected) return
    await run(async () => {
      if (action === 'complete') {
        await api.post<VisitSchedule, undefined>(`/api/v1/visit-schedules/${selected.id}/completion`, requestContext, undefined, { idempotencyKey: crypto.randomUUID() })
      } else {
        const body: CancelVisitScheduleRequest = { reason }
        await api.post<VisitSchedule, CancelVisitScheduleRequest>(`/api/v1/visit-schedules/${selected.id}/cancellation`, requestContext, body, { idempotencyKey: crypto.randomUUID() })
      }
      await reload()
      updateParam('action', null, true)
    })
  }

  const run = async (work: () => Promise<void>) => {
    setSaving(true)
    setFormError(null)
    try {
      await work()
    } catch (caught) {
      setFormError(caught instanceof ApiError ? caught.message : '방문 일정을 저장하지 못했습니다.')
    } finally {
      setSaving(false)
    }
  }

  const shiftFocus = (direction: -1 | 1) => {
    const date = parseDate(focusDate)
    if (view === 'month') {
      const day = date.getDate()
      date.setDate(1)
      date.setMonth(date.getMonth() + direction)
      const lastDay = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate()
      date.setDate(Math.min(day, lastDay))
    }
    else if (view === 'week') date.setDate(date.getDate() + direction * 7)
    else date.setDate(date.getDate() + direction)
    updateParam('date', serializeDate(date))
  }

  return (
    <main className="page schedule-page">
      <PageHeader
        eyebrow="방문 계획"
        title="방문 일정"
        description="약국별 방문 계획을 목록과 달력으로 확인하고 완료·취소 이력을 남깁니다."
        actions={<div className="page-action-group">{hasRole('admin') && <button className="secondary-button" onClick={() => updateParam('action', 'bulk')} type="button">일괄 배정</button>}<button className="primary-button" onClick={() => navigate(`/admin/visit-schedules/new?date=${focusDate}&view=${view}`)} type="button">일정 등록</button></div>}
      />

      <section aria-label="방문 일정 필터" className="panel schedule-toolbar">
        <div className="segmented-control" role="tablist">{(['list', 'month', 'week', 'day'] as CalendarView[]).map((item) => <button aria-selected={view === item} className={view === item ? 'active' : ''} key={item} onClick={() => updateParam('view', item === 'list' ? null : item)} role="tab" type="button">{viewLabel(item)}</button>)}</div>
        <div className="calendar-navigation"><button aria-label="이전 기간" className="icon-button" onClick={() => shiftFocus(-1)} type="button">‹</button><button className="date-today-button" onClick={() => updateParam('date', today())} type="button">오늘</button><strong>{range.label}</strong><button aria-label="다음 기간" className="icon-button" onClick={() => shiftFocus(1)} type="button">›</button></div>
        <div className="schedule-filters"><label><span>상태</span><select onChange={(event) => updateParam('status', event.target.value === 'all' ? null : event.target.value)} value={statusFilter}><option value="all">전체 상태</option><option value="scheduled">예정</option><option value="completed">완료</option><option value="cancelled">취소</option></select></label>{hasRole('admin') && <label><span>담당자</span><select onChange={(event) => updateParam('owner', event.target.value === 'all' ? null : event.target.value)} value={ownerFilter}><option value="all">전체 담당자</option>{owners.map((owner) => <option key={owner.id} value={owner.id}>{owner.displayName}</option>)}</select></label>}</div>
      </section>

      <section aria-label="방문 일정 검색" className="panel schedule-search-toolbar">
        <label className="schedule-search"><span>검색</span><input aria-label="방문 일정 검색" onChange={(event) => updateParam('search', event.target.value)} placeholder="거래처명, 거래처 코드, 담당자 검색" type="search" value={search} /></label>
        <label><span>시작일</span><input aria-label="방문 일정 시작일" max={toDate ?? undefined} onChange={(event) => updateParam('from', event.target.value)} type="date" value={fromDate ?? ''} /></label>
        <label><span>종료일</span><input aria-label="방문 일정 종료일" min={fromDate ?? undefined} onChange={(event) => updateParam('to', event.target.value)} type="date" value={toDate ?? ''} /></label>
        <button className="secondary-button" onClick={() => setSearchParams((current) => { const next = new URLSearchParams(current); ['search', 'from', 'to', 'status', 'owner', 'page'].forEach((key) => next.delete(key)); return next })} type="button">필터 초기화</button>
      </section>

      <QueryState correlationId={schedulesQuery.correlationId} empty={!schedulesQuery.loading && !schedulesQuery.error && visibleSchedules.length === 0} emptyDescription="필터나 조회 기간을 바꾸거나 새 일정을 등록해 보세요." emptyTitle="조회 기간에 방문 일정이 없습니다." error={schedulesQuery.error ?? accountsQuery.error ?? usersQuery.error ?? detailQuery.error} loading={schedulesQuery.loading || accountsQuery.loading || usersQuery.loading || detailQuery.loading} onRetry={() => void Promise.all([reload(), accountsQuery.reload(), usersQuery.reload()])} />

      <section className={`schedule-workspace ${creating || selected ? 'with-detail' : ''}`}>
        <div className="panel schedule-canvas">
          {view === 'list' ? <ScheduleList accountsById={accountsById} onSelect={openSchedule} selectedId={selected?.id ?? null} schedules={shownSchedules} ownersById={ownersById} /> : <ScheduleCalendar accountsById={accountsById} focusDate={focusDate} onCreate={openCreate} onSelect={openSchedule} range={range} schedules={visibleSchedules} view={view} />}
          {view === 'list' && <nav aria-label="방문 일정 페이지" className="schedule-pagination"><span>{visibleSchedules.length}건 · {currentPage} / {listPages}</span><button className="secondary-button" disabled={currentPage === 1} onClick={() => updateParam('page', String(currentPage - 1))} type="button">이전</button><button className="secondary-button" disabled={currentPage === listPages} onClick={() => updateParam('page', String(currentPage + 1))} type="button">다음</button></nav>}
        </div>
        {creating && <aside className="panel schedule-detail-drawer"><ScheduleForm accountId={accountId} accounts={accountsQuery.data ?? []} busy={saving} error={formError} note={note} onAccountChange={setAccountId} onCancel={() => navigate('/admin/visit-schedules')} onDateChange={setScheduledDate} onNoteChange={setNote} onSubmit={createSchedule} scheduledDate={scheduledDate} title="방문 일정 등록" /></aside>}
        {!creating && selected && <aside className="panel schedule-detail-drawer"><ScheduleDetail account={accountsById.get(selected.accountId)} busy={saving} editing={searchParams.get('edit') === 'schedule'} error={formError} note={note} onCancelEdit={() => updateParam('edit', null)} onCancelSchedule={() => updateParam('action', 'cancel')} onComplete={() => updateParam('action', 'complete')} onDateChange={setScheduledDate} onEdit={() => updateParam('edit', 'schedule')} onNoteChange={setNote} onSubmit={updateSchedule} ownerName={ownersById.get(selected.ownerUserId)?.displayName} schedule={selected} scheduledDate={scheduledDate} /></aside>}
      </section>

      <AuditActionDialog confirmDisabled={action === 'bulk' ? bulkAccountIds.length === 0 || !validDate(bulkDate) || bulkDate < today() : !selected} busy={saving} confirmLabel={action === 'bulk' ? '일괄 배정' : action === 'complete' ? '방문 완료' : '일정 취소'} danger={action === 'cancel'} description={action === 'bulk' ? '선택한 약국에 같은 날짜의 방문 일정을 생성합니다. 기존 열린 일정과 충돌하면 저장되지 않습니다.' : action === 'complete' ? '거래 없이 종료된 방문만 관리자가 직접 완료 처리합니다.' : '취소 사유는 방문 일정 이력과 감사 로그에 남습니다.'} error={formError} onCancel={() => updateParam('action', null)} onConfirm={performAction} open={action !== null} title={action === 'bulk' ? '방문 일정 일괄 배정' : `${selected ? accountsById.get(selected.accountId)?.name ?? '선택 일정' : '방문 일정'} ${action === 'complete' ? '완료' : '취소'}`}>
        {action === 'bulk' && <BulkScheduleFields accounts={accountsQuery.data ?? []} date={bulkDate} onAccountsChange={setBulkAccountIds} onDateChange={setBulkDate} selectedAccountIds={bulkAccountIds} />}
      </AuditActionDialog>
    </main>
  )

  function updateParam(key: string, value: string | null, replace = false) {
    const next = new URLSearchParams(searchParams)
    if (key !== 'page') next.delete('page')
    if (value) next.set(key, value)
    else next.delete(key)
    setSearchParams(next, { replace })
  }

  function openSchedule(id: string) {
    navigate(`/admin/visit-schedules/${id}?${searchParams.toString()}`)
  }

  function openCreate(date: string) {
    navigate(`/admin/visit-schedules/new?view=${view}&date=${date}`)
  }
}

function ScheduleList({ schedules, selectedId, accountsById, ownersById, onSelect }: { schedules: VisitSchedule[]; selectedId: string | null; accountsById: Map<string, Account>; ownersById: Map<string, UserSummary>; onSelect: (id: string) => void }) {
  return <div className="table-panel schedule-table"><table><thead><tr><th>방문일</th><th>약국</th><th>담당자</th><th>상태</th><th>완료 유형</th><th>완료 · 취소 일시</th><th>수정일시</th></tr></thead><tbody>{schedules.map((schedule) => <tr className={selectedId === schedule.id ? 'selected' : ''} key={schedule.id} onClick={() => onSelect(schedule.id)} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onSelect(schedule.id) } }} tabIndex={0}><td>{formatDate(schedule.scheduledDate)}<ScheduleOverdue schedule={schedule} /></td><td><strong>{accountsById.get(schedule.accountId)?.name ?? '약국 정보 없음'}</strong><small>{schedule.note ?? '메모 없음'}</small></td><td>{ownersById.get(schedule.ownerUserId)?.displayName ?? '담당자 정보 없음'}</td><td><StatusBadge status={schedule.status} /></td><td>{schedule.completionType === 'manual' ? '수동완료' : schedule.completionType === 'automatic' ? '판매 자동완료' : '—'}</td><td>{formatDateTime(schedule.completedAt ?? schedule.cancelledAt)}</td><td>{formatDateTime(schedule.updatedAt)}</td></tr>)}</tbody></table></div>
}

function ScheduleCalendar({ schedules, view, range, focusDate, accountsById, onSelect, onCreate }: { schedules: VisitSchedule[]; view: Exclude<CalendarView, 'list'>; range: CalendarRange; focusDate: string; accountsById: Map<string, Account>; onSelect: (id: string) => void; onCreate: (date: string) => void }) {
  const days = view === 'month' ? range.days : view === 'week' ? range.days : [focusDate]
  const byDate = new Map<string, VisitSchedule[]>()
  schedules.forEach((schedule) => byDate.set(schedule.scheduledDate, [...(byDate.get(schedule.scheduledDate) ?? []), schedule]))
  return <div className={`visit-calendar ${view}`}>
    {view !== 'day' && <div className="calendar-weekdays">{days.slice(0, 7).map((date) => <span key={date}>{weekday(date)}</span>)}</div>}
    <div className="calendar-grid">{days.map((date) => <section className={`${date === today() ? 'today' : ''} ${view === 'month' && date.slice(0, 7) !== focusDate.slice(0, 7) ? 'outside' : ''}`} key={date}><header><button aria-label={`${formatDate(date)} 일정 등록`} onClick={() => onCreate(date)} type="button"><strong>{Number(date.slice(-2))}</strong><span>{view === 'day' ? weekday(date) : '+'}</span></button></header><div className="calendar-events">{(byDate.get(date) ?? []).map((schedule) => <button className={`calendar-event ${schedule.status}`} key={schedule.id} onClick={() => onSelect(schedule.id)} type="button"><span>{accountsById.get(schedule.accountId)?.name ?? '약국'}</span><ScheduleOverdue schedule={schedule} />{schedule.note && <small>{schedule.note}</small>}</button>)}</div></section>)}</div>
  </div>
}

function ScheduleDetail({ schedule, account, ownerName, editing, scheduledDate, note, busy, error, onEdit, onCancelEdit, onDateChange, onNoteChange, onSubmit, onComplete, onCancelSchedule }: { schedule: VisitSchedule; account?: Account; ownerName?: string; editing: boolean; scheduledDate: string; note: string; busy: boolean; error: string | null; onEdit: () => void; onCancelEdit: () => void; onDateChange: (value: string) => void; onNoteChange: (value: string) => void; onSubmit: (event: FormEvent) => void; onComplete: () => void; onCancelSchedule: () => void }) {
  return <div className="schedule-detail-content"><div className="detail-title"><div><p className="eyebrow">방문 일정 상세</p><h2>{account?.name ?? '약국 정보 없음'}</h2><p>{formatDate(schedule.scheduledDate)}<ScheduleOverdue schedule={schedule} /></p></div><StatusBadge status={schedule.status} /></div>{editing && schedule.status === 'scheduled' ? <form className="compact-form" onSubmit={onSubmit}><label>방문일<input min={today()} onChange={(event) => onDateChange(event.target.value)} required type="date" value={scheduledDate} /></label><label>메모<textarea onChange={(event) => onNoteChange(event.target.value)} rows={4} value={note} /></label>{error && <div className="form-error" role="alert">{error}</div>}<div className="form-actions"><button className="secondary-button" onClick={onCancelEdit} type="button">취소</button><button className="primary-button small" disabled={busy} type="submit">{busy ? '저장 중…' : '변경 저장'}</button></div></form> : <><dl className="detail-list"><div><dt>담당 영업사원</dt><dd>{ownerName ?? '담당자 정보 없음'}</dd></div><div><dt>일정 상태</dt><dd>{scheduleStatusLabel(schedule.status)}</dd></div><div className="full"><dt>메모</dt><dd>{schedule.note ?? '등록된 메모가 없습니다.'}</dd></div><div><dt>등록 시각</dt><dd>{formatDateTime(schedule.createdAt)}</dd></div><div><dt>처리 시각</dt><dd>{formatDateTime(schedule.completedAt ?? schedule.cancelledAt)}</dd></div>{schedule.cancellationReason && <div className="full"><dt>취소 사유</dt><dd>{schedule.cancellationReason}</dd></div>}</dl>{schedule.status === 'scheduled' && <div className="user-action-bar"><button className="secondary-button" onClick={onEdit} type="button">일정 수정</button><button className="primary-button small" onClick={onComplete} type="button">방문 완료</button><button className="danger-button" onClick={onCancelSchedule} type="button">일정 취소</button></div>}</>}</div>
}

function ScheduleForm({ title, accounts, accountId, scheduledDate, note, busy, error, onAccountChange, onDateChange, onNoteChange, onCancel, onSubmit }: { title: string; accounts: Account[]; accountId: string; scheduledDate: string; note: string; busy: boolean; error: string | null; onAccountChange: (value: string) => void; onDateChange: (value: string) => void; onNoteChange: (value: string) => void; onCancel: () => void; onSubmit: (event: FormEvent) => void }) {
  return <form className="compact-form" onSubmit={onSubmit}><div><p className="eyebrow">다음 방문</p><h2>{title}</h2><p className="muted">약국에는 완료되지 않은 다음 방문 일정 한 건만 둘 수 있습니다.</p></div><label>약국<select onChange={(event) => onAccountChange(event.target.value)} required value={accountId}><option value="">약국 선택</option>{accounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}</select></label><label>방문일<input min={today()} onChange={(event) => onDateChange(event.target.value)} required type="date" value={scheduledDate} /></label><label>메모<textarea onChange={(event) => onNoteChange(event.target.value)} rows={4} value={note} /></label>{error && <div className="form-error" role="alert">{error}</div>}<div className="form-actions"><button className="secondary-button" onClick={onCancel} type="button">취소</button><button className="primary-button small" disabled={busy || !accountId} type="submit">{busy ? '저장 중…' : '일정 등록'}</button></div></form>
}

function BulkScheduleFields({ accounts, selectedAccountIds, date, onAccountsChange, onDateChange }: { accounts: Account[]; selectedAccountIds: string[]; date: string; onAccountsChange: (ids: string[]) => void; onDateChange: (date: string) => void }) {
  const toggle = (id: string) => onAccountsChange(selectedAccountIds.includes(id) ? selectedAccountIds.filter((item) => item !== id) : [...selectedAccountIds, id])
  return <div className="bulk-schedule-fields"><label>방문일<input min={today()} onChange={(event) => onDateChange(event.target.value)} required type="date" value={date} /></label><fieldset><legend>약국 선택 <span>{selectedAccountIds.length}곳</span></legend><div className="bulk-account-list">{accounts.map((account) => <label key={account.id}><input checked={selectedAccountIds.includes(account.id)} onChange={() => toggle(account.id)} type="checkbox" /><span><strong>{account.name}</strong><small>{account.code}</small></span></label>)}</div></fieldset></div>
}

interface CalendarRange { from: string; to: string; label: string; days: string[] }

function calendarRange(view: CalendarView, focusDate: string): CalendarRange {
  const focus = parseDate(focusDate)
  if (view === 'month') {
    const first = new Date(focus.getFullYear(), focus.getMonth(), 1)
    const start = new Date(first)
    start.setDate(first.getDate() - first.getDay())
    const days = Array.from({ length: 42 }, (_, index) => addDays(start, index))
    return { from: days[0], to: days[41], label: `${focus.getFullYear()}년 ${focus.getMonth() + 1}월`, days }
  }
  if (view === 'week') {
    const start = new Date(focus)
    start.setDate(focus.getDate() - focus.getDay())
    const days = Array.from({ length: 7 }, (_, index) => addDays(start, index))
    return { from: days[0], to: days[6], label: `${formatDate(days[0])} – ${formatDate(days[6])}`, days }
  }
  if (view === 'day') return { from: focusDate, to: focusDate, label: `${formatDate(focusDate)} ${weekday(focusDate)}`, days: [focusDate] }
  const from = addDays(focus, -30)
  const to = addDays(focus, 90)
  return { from, to, label: '전체 일정', days: [] }
}

function validDate(value: string | null) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null
  const date = new Date(`${value}T00:00:00`)
  return Number.isFinite(date.getTime()) && serializeDate(date) === value ? value : null
}

function parseDate(value: string) { return new Date(`${value}T00:00:00`) }
function serializeDate(date: Date) { return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 10) }
function addDays(date: Date, count: number) { const next = new Date(date); next.setDate(next.getDate() + count); return serializeDate(next) }
function today() { return serializeDate(new Date()) }
function weekday(value: string) { return new Intl.DateTimeFormat('ko-KR', { weekday: 'short' }).format(parseDate(value)) }
function viewLabel(value: CalendarView) { return value === 'list' ? '목록' : value === 'month' ? '월' : value === 'week' ? '주' : '일' }
function scheduleStatusLabel(value: VisitSchedule['status']) { return value === 'scheduled' ? '방문 예정' : value === 'completed' ? '방문 완료' : '일정 취소' }
function calendarView(value: string | null): CalendarView { return value === 'month' || value === 'week' || value === 'day' ? value : 'list' }
function scheduleAction(value: string | null): ScheduleAction { return value === 'cancel' || value === 'complete' || value === 'bulk' ? value : null }

function ScheduleOverdue({ schedule }: { schedule: VisitSchedule }) {
  const { session } = useAuth()
  const businessDate = new Intl.DateTimeFormat('en-CA', { timeZone: session?.tenant.timezone ?? 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
  const days = Math.floor((Date.parse(`${businessDate}T00:00:00Z`) - Date.parse(`${schedule.scheduledDate}T00:00:00Z`)) / 86_400_000)
  return schedule.status === 'scheduled' && days > 0 ? <span className="schedule-overdue">연체 {days}일</span> : null
}
