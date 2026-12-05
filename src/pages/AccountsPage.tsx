import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import type { AccountTransferTargetResponse, CreateAccountRequest, UpdateAccountRequest } from '../api/generated'
import { api, ApiError } from '../api/client'
import type { Account, AdminUser, Product, UserSummary } from '../api/types'
import { useApiPagedQuery } from '../api/useApiPagedQuery'
import { useApiQuery } from '../api/useApiQuery'
import { useScopedOperation } from '../shared/useScopedOperation'
import { useDialogFocus } from '../shared/useDialogFocus'
import { useAuth } from '../auth/authContextState'
import { QueryState } from '../shared/QueryState'
import { CompositionSearchInput } from '../shared/CompositionSearchInput'
import { formatCurrency, formatDate, formatDateTime } from '../shared/format'
import { AccountProductPanel } from './accounts/AccountProductPanel'
import { AccountTransferHistory, AccountTransferPanel } from './accounts/AccountTransferPanel'
import { AccountStatusDialog, AccountTransferDrawer, AccountVisitsPanel } from './accounts/AccountDetailActions'

type AccountUser = Pick<UserSummary, 'id' | 'displayName'>
const LIST_PAGE_SIZE = 5

export function AccountsPage() {
  const { hasRole, requestContext, session, tenantSubdomain } = useAuth()
  const navigate = useNavigate()
  const { resourceId } = useParams()
  const [searchParams, setSearchParams] = useSearchParams()
  const [page, setPage] = useState(1)
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<AccountFieldErrors>({})
  const [form, setForm] = useState<AccountForm>(emptyForm)
  const [initialForm, setInitialForm] = useState<AccountForm>(emptyForm)
  const [confirmClose, setConfirmClose] = useState(false)
  const [toast, setToast] = useState<string | null>(null)

  const creating = resourceId === 'new'
  const selectedId = resourceId && resourceId !== 'new' ? resourceId : null
  const editing = Boolean(selectedId && searchParams.get('edit') === 'details')
  const drawerOpen = creating || editing
  const editorScope = `${session?.user.id}:${tenantSubdomain}:${resourceId}:${drawerOpen}`
  const operation = useScopedOperation(editorScope)
  const initializedEditor = useRef<string | null>(null)
  const detailTab = accountTab(searchParams.get('tab'))
  const search = searchParams.get('q') ?? ''
  const statusFilter = searchParams.get('status') ?? 'ALL'
  const ownerFilter = searchParams.get('owner') ?? 'ALL'
  const frequencyFilter = searchParams.get('frequency') ?? 'ALL'
  const creditFilter = searchParams.get('credit') ?? 'ALL'

  const query = useApiPagedQuery<Account>('/api/v1/accounts')
  const detailQuery = useApiQuery<Account>(selectedId ? `/api/v1/accounts/${selectedId}` : null)
  const usersQuery = useApiPagedQuery<AdminUser>(hasRole('admin') ? '/api/v1/admin/users' : null)
  const targetsQuery = useApiPagedQuery<AccountTransferTargetResponse>(hasRole('sales_rep') && !hasRole('admin') ? '/api/v1/account-transfers/targets' : null)
  const productsQuery = useApiPagedQuery<Product>(hasRole('admin', 'sales_rep') ? '/api/v1/products' : null)
  const allAccounts = useMemo(() => query.data ?? [], [query.data])
  const selected = detailQuery.data
  const allUsers: AccountUser[] = useMemo(() => {
    if (hasRole('admin')) return (usersQuery.data ?? []).map(user => ({ id: user.id, displayName: user.name }))
    const targets = (targetsQuery.data ?? []).flatMap(user => user.id && user.displayName ? [{ id: user.id, displayName: user.displayName }] : [])
    if (session?.user && !targets.some(user => user.id === session.user.id)) targets.push({ id: session.user.id, displayName: session.user.displayName })
    return targets
  }, [hasRole, usersQuery.data, targetsQuery.data, session?.user])
  const salesUsers = hasRole('admin') ? allUsers.filter(user => usersQuery.data?.find(item => item.id === user.id)?.roles.includes('sales_rep')) : allUsers
  const activeSalesUsers = hasRole('admin') ? salesUsers.filter(user => usersQuery.data?.find(item => item.id === user.id)?.status === 'active') : salesUsers
  const usersById = useMemo(() => new Map(allUsers.map(user => [user.id, user])), [allUsers])
  const canEditSelected = hasRole('admin') || Boolean(hasRole('sales_rep') && selected?.ownerUserId === session?.user.id)

  const filteredAccounts = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase()
    return allAccounts.filter((account) => {
      const matchesSearch = !normalizedSearch || [
        account.name,
        account.code,
        account.businessRegistrationNumber,
        account.pharmacyLicenseNumber,
        account.email,
        account.licenseNumber,
      ].some((value) => value?.toLowerCase().includes(normalizedSearch))
      const matchesStatus = statusFilter === 'ALL' || account.status === statusFilter
      const matchesOwner = ownerFilter === 'ALL' || account.ownerUserId === ownerFilter
      const matchesFrequency = frequencyFilter === 'ALL'
        || (frequencyFilter === 'none' ? !account.visitFrequencyCode : account.visitFrequencyCode === frequencyFilter)
      const hasLimit = (account.creditLimit ?? 0) > 0
      const reachedLimit = hasLimit && account.currentReceivableBalance >= account.creditLimit!
      const matchesCredit = creditFilter === 'ALL'
        || (creditFilter === 'none' && !hasLimit)
        || (creditFilter === 'normal' && hasLimit && !reachedLimit)
        || (creditFilter === 'reached' && reachedLimit)
      return matchesSearch && matchesStatus && matchesOwner && matchesFrequency && matchesCredit
    })
  }, [allAccounts, creditFilter, frequencyFilter, ownerFilter, search, statusFilter])

  const totalPages = Math.max(1, Math.ceil(filteredAccounts.length / LIST_PAGE_SIZE))
  const safePage = Math.min(page, totalPages)
  const pageRows = filteredAccounts.slice((safePage - 1) * LIST_PAGE_SIZE, safePage * LIST_PAGE_SIZE)
  const dirty = drawerOpen && JSON.stringify(form) !== JSON.stringify(initialForm)

  useEffect(() => {
    setPage(1)
  }, [creditFilter, frequencyFilter, ownerFilter, search, statusFilter])

  useEffect(() => {
    if (!drawerOpen) return
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = previousOverflow
    }
  }, [drawerOpen])

  useEffect(() => {
    setSaving(false)
    setConfirmClose(false)
  }, [editorScope])

  useEffect(() => {
    if (!drawerOpen) { initializedEditor.current = null; return }
    if (initializedEditor.current === editorScope) return
    if (creating) {
      initializedEditor.current = editorScope
      const next = { ...emptyForm, ownerUserId: hasRole('admin') ? '' : session?.user.id ?? '' }
      setForm(next)
      setInitialForm(next)
      setFieldErrors({})
      setFormError(null)
      return
    }
    if (editing && selected) {
      initializedEditor.current = editorScope
      const next = toForm(selected)
      setForm(next)
      setInitialForm(next)
      setFieldErrors({})
      setFormError(null)
    }
  }, [creating, drawerOpen, editing, editorScope, selected, hasRole, session?.user.id])

  useEffect(() => {
    if (!toast) return
    const timeout = window.setTimeout(() => setToast(null), 3500)
    return () => window.clearTimeout(timeout)
  }, [toast])

  const saveAccount = async (event: FormEvent) => {
    event.preventDefault()
    if (!requestContext || (!creating && (!selected || !canEditSelected))) return
    const validation = validateAccountForm(form, allAccounts, creating ? null : selected?.id ?? null)
    setFieldErrors(validation)
    if (Object.keys(validation).length > 0) {
      setFormError('필수 항목과 입력 형식을 다시 확인해 주세요.')
      return
    }

    const active = operation.begin()
    if (!active) return
    setSaving(true)
    setFormError(null)
    try {
      const common = {
        name: form.name.trim(),
        businessRegistrationNumber: nullableDigits(form.businessRegistrationNumber),
        pharmacyLicenseNumber: nullable(form.pharmacyLicenseNumber),
        businessType: nullable(form.businessType),
        businessItem: nullable(form.businessItem),
        licenseNumber: nullable(form.licenseNumber),
        email: nullable(form.email)?.toLowerCase() ?? null,
        representativeName: selected?.representativeName ?? null,
        primaryContactName: nullable(form.primaryContactName),
        phone: nullable(form.phone),
        mobilePhone: nullable(form.mobilePhone),
        addressLine1: nullable(form.addressLine1),
        addressLine2: nullable(form.addressLine2),
        postalCode: nullable(form.postalCode),
        deliveryRecipientName: form.usePrimaryContactForDelivery ? null : nullable(form.deliveryRecipientName),
        deliveryPhone: form.usePrimaryContactForDelivery ? null : nullable(form.deliveryPhone),
        deliveryAddressLine1: form.usePrimaryAddressForDelivery ? null : nullable(form.deliveryAddressLine1),
        deliveryAddressLine2: form.usePrimaryAddressForDelivery ? null : nullable(form.deliveryAddressLine2),
        deliveryPostalCode: form.usePrimaryAddressForDelivery ? null : nullable(form.deliveryPostalCode),
        usePrimaryContactForDelivery: form.usePrimaryContactForDelivery,
        usePrimaryAddressForDelivery: form.usePrimaryAddressForDelivery,
        visitFrequencyCode: nullable(form.visitFrequencyCode),
        defaultPaymentAmount: form.defaultPaymentAmount === '' ? null : Number(form.defaultPaymentAmount),
        shareMessageTemplate: nullable(form.shareMessageTemplate),
        memo: nullable(form.memo),
        creditLimit: form.creditLimit === '' ? null : Number(form.creditLimit),
      }

      if (creating) {
        const body: CreateAccountRequest = { ownerUserId: hasRole('admin') ? form.ownerUserId : session!.user.id, ...common }
        await api.post<Account, CreateAccountRequest>('/api/v1/accounts', requestContext, body)
        if (!active.isCurrent()) return
        await query.reload()
        if (!active.isCurrent()) return
        setToast('거래처가 등록되었습니다.')
        navigate(listPath(searchParams), { replace: true })
      } else if (selected) {
        const body: UpdateAccountRequest = { ownerUserId: selected.ownerUserId, status: form.status, ...common }
        await api.put<Account, UpdateAccountRequest>(`/api/v1/accounts/${selected.id}`, requestContext, body)
        if (!active.isCurrent()) return
        await Promise.all([query.reload(), detailQuery.reload()])
        if (!active.isCurrent()) return
        setToast('거래처 정보가 저장되었습니다.')
        updateLocationParam('edit', null, true)
      }
    } catch (caught) {
      if (!active.isCurrent()) return
      if (caught instanceof ApiError) {
        setFormError(caught.message)
        setFieldErrors(Object.fromEntries((caught.fieldErrors ?? []).map((error) => [mapApiField(error.field), error.message])))
      } else {
        setFormError('거래처 정보를 저장하지 못했습니다.')
      }
    } finally {
      if (active.isCurrent()) setSaving(false)
      active.finish()
    }
  }

  const requestDrawerClose = () => {
    if (saving) return
    if (dirty) setConfirmClose(true)
    else closeDrawer()
  }

  const closeDrawer = () => {
    setConfirmClose(false)
    if (creating) navigate(listPath(searchParams), { replace: true })
    else updateLocationParam('edit', null, true)
  }

  const setFilter = (key: string, value: string) => updateLocationParam(key, value === 'ALL' ? null : value)

  return (
    <main className="account-admin-page">
      {!selectedId || creating ? (
        <>
          <header className="account-admin-header">
            <p>기준정보 관리 / 거래처 관리</p>
            <div>
              <section><h1>거래처 관리</h1><span>거래처 기본정보, 담당자, 방문주기와 미수금을 한곳에서 관리합니다.</span></section>
              {hasRole('admin', 'sales_rep') && <button className="account-primary-button" onClick={() => navigate('/admin/accounts/new')} type="button">거래처 등록</button>}
            </div>
          </header>

          <section className="account-admin-content">
            <div className="account-filters" aria-label="거래처 필터">
              <CompositionSearchInput label="거래처 검색" onCommit={(value) => updateLocationParam('q', value || null, true)} placeholder="거래처명, 코드, 사업자등록번호, 이메일, 면허번호 검색" value={search} />
              <select aria-label="상태 필터" onChange={(event) => setFilter('status', event.target.value)} value={statusFilter}><option value="ALL">전체 상태</option><option value="active">활성</option><option value="inactive">비활성</option></select>
              <select aria-label="담당자 필터" onChange={(event) => setFilter('owner', event.target.value)} value={ownerFilter}><option value="ALL">전체 담당자</option>{salesUsers.map((user) => <option key={user.id} value={user.id}>{user.displayName}</option>)}</select>
              <select aria-label="방문주기 필터" onChange={(event) => setFilter('frequency', event.target.value)} value={frequencyFilter}><option value="ALL">전체 방문주기</option><option value="weekly">주 1회</option><option value="twice_monthly">월 2회</option><option value="monthly">월 1회</option><option value="ad_hoc">비정기</option><option value="none">미지정</option></select>
              <select aria-label="미수금 한도 필터" onChange={(event) => setFilter('credit', event.target.value)} value={creditFilter}><option value="ALL">전체 미수금 한도 상태</option><option value="none">한도 없음</option><option value="normal">정상</option><option value="reached">한도 도달/초과</option></select>
            </div>

            <QueryState correlationId={query.correlationId} empty={false} error={query.error ?? usersQuery.error ?? targetsQuery.error ?? productsQuery.error} loading={query.loading || usersQuery.loading || targetsQuery.loading || productsQuery.loading} onRetry={() => void Promise.all([query.reload(), usersQuery.reload(), targetsQuery.reload(), productsQuery.reload()])} />

            {!query.loading && !query.error && (
              <div className="account-table-card">
                <div className="account-table-scroll">
                  <table>
                    <thead><tr><th>거래처명</th><th>시/도</th><th>구/군</th><th>약사명</th><th>대표전화</th><th>담당자</th><th>최근방문일</th><th>방문주기</th><th className="numeric">미수금 / 한도</th><th>상태</th><th>수정일시/수정자</th><th aria-label="행 작업" /></tr></thead>
                    <tbody>
                      {pageRows.map((account) => {
                        const region = accountRegion(account.addressLine1)
                        return (
                          <tr key={account.id}>
                            <td><button className="account-name-link" onClick={() => navigate(accountDetailPath(account.id, searchParams))} type="button">{account.name}</button><small>{account.code}</small></td>
                            <td>{region.province}</td><td>{region.district}</td><td>{account.primaryContactName ?? '—'}</td><td className="tabular">{account.phone ?? '—'}</td><td>{usersById.get(account.ownerUserId)?.displayName ?? '배정 완료'}</td><td className="tabular muted">{formatDate(account.lastVisitAt)}</td><td className="muted">{visitFrequencyLabel(account.visitFrequencyCode)}</td>
                            <td className={`numeric tabular ${account.currentReceivableBalance < 0 ? 'credit' : ''}`}><strong>{formatCurrency(account.currentReceivableBalance)}</strong><CreditLimitStatus account={account} /></td>
                            <td><AccountStatus status={account.status} /></td>
                            <td className="account-audit-cell"><span>{formatDateTime(account.updatedAt)}</span><small>{usersById.get(account.updatedByUserId)?.displayName ?? '관리자'}</small></td>
                            <td><button aria-label={`${account.name} 열기`} className="account-row-action" onClick={() => navigate(accountDetailPath(account.id, searchParams))} type="button">›</button></td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
                {filteredAccounts.length === 0 && <div className="account-empty-state"><strong>검색 결과가 없습니다</strong><span>검색어와 선택한 필터 조건을 확인해 주세요.</span><button onClick={() => setSearchParams(new URLSearchParams())} type="button">필터 초기화</button></div>}
                <footer className="account-table-footer"><span>{rangeLabel(filteredAccounts.length, safePage)}</span><div><button disabled={safePage === 1} onClick={() => setPage((current) => Math.max(1, current - 1))} type="button">이전</button><span>{safePage} / {totalPages}</span><button disabled={safePage === totalPages} onClick={() => setPage((current) => Math.min(totalPages, current + 1))} type="button">다음</button></div></footer>
              </div>
            )}
          </section>
        </>
      ) : selected ? (
        <AccountDetail key={`${session?.user.id}:${tenantSubdomain}:${selected.id}`} account={selected} detailTab={detailTab} onBack={() => navigate(listPath(searchParams))} onEdit={() => updateLocationParam('edit', 'details')} onReload={async () => { await Promise.all([query.reload(), detailQuery.reload()]) }} onTab={(tab) => updateLocationParam('tab', tab === 'details' ? null : tab)} productQuery={productsQuery} salesUsers={activeSalesUsers} usersById={usersById} onTransferred={async () => { await query.reload(); navigate(listPath(searchParams), { replace: true }) }} />
      ) : (
        <section className="account-admin-content"><QueryState empty={!detailQuery.loading && !detailQuery.error && !selected} emptyTitle="거래처 정보를 확인할 수 없습니다." error={detailQuery.error} correlationId={detailQuery.correlationId} loading={detailQuery.loading} onRetry={detailQuery.reload} /></section>
      )}

      {drawerOpen && (creating || canEditSelected) && (creating || selected) && <AccountDrawer creating={creating} dirty={dirty} expectedCode={nextAccountCode(allAccounts.map((account) => account.code))} fieldErrors={fieldErrors} form={form} formError={formError} onChange={updateForm} onClose={requestDrawerClose} onSubmit={saveAccount} salesUsers={activeSalesUsers} saving={saving} />}

      {confirmClose && <AccountDiscardDialog onDiscard={closeDrawer} onContinue={() => setConfirmClose(false)} />}

      {toast && <div className="account-toast" role="status"><span>완료</span><p>{toast}</p><button aria-label="알림 닫기" onClick={() => setToast(null)} type="button">✕</button></div>}
    </main>
  )

  function updateForm(field: keyof AccountForm, value: string | boolean) {
    setFormError(null)
    setFieldErrors((current) => ({
      ...current,
      [field]: undefined,
      ...((field === 'phone' || field === 'mobilePhone') ? { phone: undefined, mobilePhone: undefined } : {}),
    }))
    setForm((current) => {
      if (field === 'usePrimaryContactForDelivery' && value === false) return { ...current, usePrimaryContactForDelivery: false, deliveryRecipientName: current.deliveryRecipientName || current.primaryContactName, deliveryPhone: current.deliveryPhone || current.mobilePhone || current.phone }
      if (field === 'usePrimaryAddressForDelivery' && value === false) return { ...current, usePrimaryAddressForDelivery: false, deliveryPostalCode: current.deliveryPostalCode || current.postalCode, deliveryAddressLine1: current.deliveryAddressLine1 || current.addressLine1, deliveryAddressLine2: current.deliveryAddressLine2 || current.addressLine2 }
      return { ...current, [field]: value }
    })
  }

  function updateLocationParam(key: string, value: string | null, replace = false) {
    const next = new URLSearchParams(searchParams)
    if (value) next.set(key, value)
    else next.delete(key)
    setSearchParams(next, { replace })
  }
}

interface AccountDetailProps {
  account: Account
  detailTab: AccountTab
  onBack: () => void
  onEdit: () => void
  onReload: () => Promise<void>
  onTab: (tab: AccountTab) => void
  onTransferred: () => Promise<void>
  productQuery: ReturnType<typeof useApiPagedQuery<Product>>
  salesUsers: AccountUser[]
  usersById: Map<string, AccountUser>
}

function AccountDiscardDialog({ onDiscard, onContinue }: { onDiscard: () => void; onContinue: () => void }) {
  const focus = useDialogFocus<HTMLElement>({ onDismiss: onContinue })
  return <div className="account-confirm-overlay" role="presentation"><section {...focus} aria-labelledby="account-confirm-title" aria-modal="true" className="account-confirm-dialog" role="dialog"><h2 id="account-confirm-title">저장되지 않은 변경이 있습니다</h2><p>지금 닫으면 입력한 내용이 사라집니다. 계속 편집하거나 변경을 버릴 수 있습니다.</p><div><button className="discard" onClick={onDiscard} type="button">변경 버리기</button><button className="continue" onClick={onContinue} type="button">계속 편집</button></div></section></div>
}

function AccountDetail({ account, detailTab, onBack, onEdit, onReload, onTab, onTransferred, productQuery, salesUsers, usersById }: AccountDetailProps) {
  const { session, hasRole } = useAuth()
  const canManageAccount = hasRole('admin') || (hasRole('sales_rep') && account.ownerUserId === session?.user.id)
  const [transferOpen, setTransferOpen] = useState(false)
  const [transferBusy, setTransferBusy] = useState(false)
  const [statusOpen, setStatusOpen] = useState(false)
  return (
    <section className="account-detail-page">
      <header className="account-detail-header">
        <button className="account-back-button" onClick={onBack} type="button">‹ 거래처 목록</button>
        <div><section><h1>{account.name}</h1><span>{account.code}</span></section><AccountStatus status={account.status} /><span className="account-owner-badge">담당자 {usersById.get(account.ownerUserId)?.displayName ?? '정보 없음'}</span>{canManageAccount && <div className="account-detail-actions"><button className="account-secondary-button" onClick={() => setTransferOpen(true)} type="button">담당자 이관</button><button className="account-secondary-button" onClick={() => setStatusOpen(true)} type="button">상태 변경</button><button className="account-primary-button" onClick={onEdit} type="button">수정</button></div>}</div>
        <nav aria-label="거래처 상세 메뉴">{accountTabs.map(([tab, label]) => <button aria-current={detailTab === tab ? 'page' : undefined} className={detailTab === tab ? 'active' : ''} key={tab} onClick={() => onTab(tab)} type="button">{label}{tab === 'products' && <span>{account.productMappings.length}</span>}</button>)}</nav>
      </header>
      <div className="account-detail-content">
        {account.status !== 'active' && <div className="account-inactive-notice"><strong>비활성 거래처입니다</strong><p>신규 방문·판매·택배요청 선택 목록에서 제외됩니다. 기존 거래와 미수금 이력은 보존됩니다.</p></div>}
        {detailTab === 'details' && <div className="account-detail-grid">
          <DetailCard title="식별 정보"><dl><div><dt>거래처명</dt><dd>{account.name}</dd></div><div><dt>거래처 코드</dt><dd>{account.code}</dd></div><div><dt>사업자등록번호</dt><dd>{formatRegistrationNumber(account.businessRegistrationNumber)}</dd></div><div><dt>요양기관기호</dt><dd>{account.pharmacyLicenseNumber ?? '—'}</dd></div><div><dt>업태 / 종목</dt><dd>{[account.businessType, account.businessItem].filter(Boolean).join(' / ') || '—'}</dd></div><div><dt>면허번호</dt><dd>{account.licenseNumber ?? '—'}</dd></div><div><dt>방문주기</dt><dd>{visitFrequencyLabel(account.visitFrequencyCode)}</dd></div><div><dt>기본 수금액</dt><dd>{account.defaultPaymentAmount == null ? '미설정' : formatCurrency(account.defaultPaymentAmount)}</dd></div><div><dt>공유 문구</dt><dd>{account.shareMessageTemplate ?? '회사 기본 문구 사용'}</dd></div><div><dt>메모</dt><dd>{account.memo ?? '—'}</dd></div></dl></DetailCard>
          <article className="account-detail-card account-balance-card"><h2>현재 미수금</h2><p>판매와 수금 내역을 반영한 현재 잔액입니다.</p><strong className={account.currentReceivableBalance < 0 ? 'credit' : ''}>{formatCurrency(account.currentReceivableBalance)}</strong><CreditLimitStatus account={account} expanded /><span>음수 금액은 선수금을 뜻합니다.</span></article>
        </div>}
        {detailTab === 'contact' && <DetailCard title="연락처 및 주소"><dl><div><dt>약사명</dt><dd>{account.primaryContactName ?? '—'}</dd></div><div><dt>대표전화</dt><dd>{account.phone ?? '—'}</dd></div><div><dt>약사 휴대전화</dt><dd>{account.mobilePhone ?? '—'}</dd></div><div><dt>이메일</dt><dd>{account.email ? <a href={`mailto:${account.email}`}>{account.email}</a> : '—'}</dd></div><div><dt>우편번호</dt><dd>{account.postalCode ?? '—'}</dd></div><div><dt>기본 주소</dt><dd>{account.addressLine1 ?? '—'}</dd></div><div><dt>상세 주소</dt><dd>{account.addressLine2 ?? '—'}</dd></div></dl></DetailCard>}
        {detailTab === 'delivery' && <DetailCard title="배송 정보"><p>새 택배요청에 사용할 배송 정보입니다. 이미 생성된 요청의 배송 정보는 유지됩니다.</p><dl><div><dt>수령인 정보</dt><dd><span className="account-sync-badge">{account.usePrimaryContactForDelivery ? '기본 담당자 정보 사용' : '별도 입력'}</span></dd></div><div><dt>택배 수령인</dt><dd>{account.usePrimaryContactForDelivery ? account.primaryContactName ?? '—' : account.deliveryRecipientName ?? '—'}</dd></div><div><dt>택배 연락처</dt><dd>{account.usePrimaryContactForDelivery ? nullable(account.mobilePhone ?? '') ?? nullable(account.phone ?? '') ?? '—' : account.deliveryPhone ?? '—'}</dd></div><div><dt>주소 정보</dt><dd><span className="account-sync-badge">{account.usePrimaryAddressForDelivery ? '기본 주소 사용' : '별도 입력'}</span></dd></div><div><dt>택배 주소</dt><dd>{account.usePrimaryAddressForDelivery ? formatAddress(account.postalCode, account.addressLine1, account.addressLine2) : formatAddress(account.deliveryPostalCode, account.deliveryAddressLine1, account.deliveryAddressLine2)}</dd></div></dl></DetailCard>}
        {detailTab === 'owner' && <DetailCard title="담당자"><p>담당자 변경 시 미수금과 예정 방문 등 이관 대상을 함께 확인합니다.</p><div className="account-owner-card"><span aria-hidden="true">담당</span><div><strong>{usersById.get(account.ownerUserId)?.displayName ?? '담당자 정보 없음'}</strong><small>현재 영업 담당자</small></div>{canManageAccount && <button className="account-secondary-button" onClick={() => setTransferOpen(true)} type="button">이관 실행</button>}</div></DetailCard>}
        {detailTab === 'products' && <><QueryState loading={productQuery.loading} error={productQuery.error} correlationId={productQuery.correlationId} onRetry={() => void productQuery.reload()} />{!productQuery.loading && !productQuery.error && <AccountProductPanel account={account} onReload={onReload} products={productQuery.data ?? []} />}</>}
        {detailTab === 'visits' && <AccountVisitsPanel account={account} usersById={usersById} />}
        {detailTab === 'transfer' && <DetailCard title="이관 이력"><p>이관 당시의 담당자와 미수금, 사유를 보존합니다.</p><AccountTransferHistory accountId={account.id} usersById={usersById} /></DetailCard>}
        {detailTab === 'system' && <DetailCard title="시스템 정보"><p>서버에서 생성·관리하는 읽기 전용 정보입니다.</p><dl className="account-system-values"><div><dt>거래처 ID</dt><dd>{account.id}</dd></div><div><dt>회사 ID</dt><dd>{session?.tenant.id ?? '확인 필요'}</dd></div><div><dt>생성자</dt><dd>{account.createdByUserName?.trim() || '생성자 정보 없음'}</dd></div><div><dt>최종 수정자</dt><dd>{usersById.get(account.updatedByUserId)?.displayName ?? '수정자 정보 없음'}</dd></div><div><dt>생성 일시</dt><dd>{formatDateTime(account.createdAt)}</dd></div><div><dt>수정 일시</dt><dd>{formatDateTime(account.updatedAt)}</dd></div></dl></DetailCard>}
        {detailTab === 'history' && <DetailCard title="변경 이력"><p>거래처 정보와 상태, 담당자 이관, 단가 및 적용일 변경은 감사 이력에 기록됩니다.</p><div className="account-history-link"><span>시스템의 감사 이력에서 기록을 확인할 수 있습니다.</span><Link to="/audit">감사 이력 열기</Link></div></DetailCard>}
      </div>
      {canManageAccount && transferOpen && <AccountTransferDrawer busy={transferBusy} onClose={() => setTransferOpen(false)}><AccountTransferPanel account={account} salesUsers={salesUsers} onReload={hasRole('admin') ? onReload : onTransferred} onBusyChange={setTransferBusy} onComplete={() => { setTransferOpen(false); if (hasRole('admin')) onTab('transfer') }} /></AccountTransferDrawer>}
      {canManageAccount && statusOpen && <AccountStatusDialog account={account} onClose={() => setStatusOpen(false)} onReload={onReload} />}
    </section>
  )
}

function DetailCard({ children, title }: { children: ReactNode; title: string }) {
  return <article className="account-detail-card"><h2>{title}</h2>{children}</article>
}

interface AccountDrawerProps {
  creating: boolean
  dirty: boolean
  expectedCode: string
  fieldErrors: AccountFieldErrors
  form: AccountForm
  formError: string | null
  onChange: (field: keyof AccountForm, value: string | boolean) => void
  onClose: () => void
  onSubmit: (event: FormEvent) => void
  salesUsers: AccountUser[]
  saving: boolean
}

function AccountDrawer({ creating, dirty, expectedCode, fieldErrors, form, formError, onChange, onClose, onSubmit, salesUsers, saving }: AccountDrawerProps) {
  const { hasRole, session } = useAuth()
  const dialogFocus = useDialogFocus<HTMLFormElement>({ onDismiss: onClose, busy: saving })
  const errorCount = Object.values(fieldErrors).filter(Boolean).length
  const codeDisplay = creating ? `저장 시 자동 생성 · 예상 코드 ${expectedCode}` : form.code
  return (
    <div className="account-drawer-overlay" role="presentation">
      <form {...dialogFocus} aria-labelledby="account-drawer-title" aria-modal="true" className="account-drawer" noValidate onSubmit={onSubmit} role="dialog">
        <header><div><h2 id="account-drawer-title">{creating ? '거래처 등록' : '거래처 수정'}</h2>{dirty && <span>저장되지 않은 변경</span>}<button aria-label="닫기" onClick={onClose} type="button">✕</button></div><p>업무에 필요한 거래처 정보를 입력해 주세요. <b>*</b> 표시는 필수 항목입니다.</p></header>
        <div className="account-drawer-body">
          {(formError || errorCount > 0) && <div className="account-validation-summary" role="alert"><strong>입력값을 확인해 주세요</strong><span>{errorCount > 0 ? `${errorCount}개 항목을 확인해 주세요.` : formError}</span></div>}
          <AccountFormSection title="식별 정보">
            <div className="account-generated-code"><span>거래처 코드</span><output aria-label="거래처 코드">{codeDisplay}</output><small>저장할 때 거래처 코드가 자동으로 생성됩니다.</small></div>
            <AccountField error={fieldErrors.name} label="거래처명" required><input aria-label="거래처명" onChange={(event) => onChange('name', event.target.value)} placeholder="예: 샘플행복약국" value={form.name} /></AccountField>
            <div className="account-form-row"><AccountField error={fieldErrors.businessRegistrationNumber} label="사업자등록번호"><input aria-label="사업자등록번호" inputMode="numeric" maxLength={12} onChange={(event) => onChange('businessRegistrationNumber', event.target.value)} placeholder="숫자 10자리" value={form.businessRegistrationNumber} /><small>숫자 10자리를 입력해 주세요. 하이픈(-)을 포함해도 됩니다.</small></AccountField><AccountField error={fieldErrors.pharmacyLicenseNumber} label="요양기관기호"><input aria-label="요양기관기호" className="mono" onChange={(event) => onChange('pharmacyLicenseNumber', event.target.value)} placeholder="예: 99000011" value={form.pharmacyLicenseNumber} /><small>요양기관기호를 앞자리 0까지 정확히 입력해 주세요.</small></AccountField></div>
            <div className="account-form-row"><AccountField label="업태"><input aria-label="업태" onChange={(event) => onChange('businessType', event.target.value)} placeholder="예: 소매" value={form.businessType} /><small>사업자등록증 기재 업태 · 선택값</small></AccountField><AccountField label="종목"><input aria-label="종목" onChange={(event) => onChange('businessItem', event.target.value)} placeholder="예: 의약품" value={form.businessItem} /><small>사업자등록증 기재 종목 · 선택값</small></AccountField></div>
            <div className="account-form-row"><AccountField error={fieldErrors.licenseNumber} label="면허번호"><input aria-label="면허번호" className="mono" onChange={(event) => onChange('licenseNumber', event.target.value)} placeholder="예: 26032" value={form.licenseNumber} /><small>면허에 기재된 번호를 입력해 주세요. 없으면 비워 두세요.</small></AccountField></div>
          </AccountFormSection>
          <AccountFormSection title="기본 연락처 및 주소">
            <AccountField error={fieldErrors.primaryContactName} label="약사명"><input aria-label="약사명" onChange={(event) => onChange('primaryContactName', event.target.value)} value={form.primaryContactName} /></AccountField>
            <div className={`account-phone-group ${fieldErrors.phone ? 'has-error' : ''}`}><small>대표전화와 휴대전화 중 하나 이상 입력해 주세요.</small><div className="account-form-row"><AccountField label="대표전화"><input aria-label="대표전화" onChange={(event) => onChange('phone', event.target.value)} value={form.phone} /></AccountField><AccountField label="약사 휴대전화"><input aria-label="약사 휴대전화" onChange={(event) => onChange('mobilePhone', event.target.value)} value={form.mobilePhone} /></AccountField></div>{fieldErrors.phone && <em>{fieldErrors.phone}</em>}</div>
            <AccountField error={fieldErrors.email} label="이메일 주소"><input aria-label="이메일 주소" maxLength={254} onChange={(event) => onChange('email', event.target.value)} placeholder="user@example.invalid" type="email" value={form.email} /><small>연락받을 이메일 주소를 입력해 주세요. 선택 항목입니다.</small></AccountField>
            <div className="account-form-row account-address-row"><AccountField error={fieldErrors.postalCode} label="우편번호"><input aria-label="우편번호" inputMode="numeric" onChange={(event) => onChange('postalCode', event.target.value)} value={form.postalCode} /></AccountField><AccountField error={fieldErrors.addressLine1} label="주소"><input aria-label="주소" onChange={(event) => onChange('addressLine1', event.target.value)} value={form.addressLine1} /></AccountField></div>
            <AccountField error={fieldErrors.addressLine2} label="상세주소"><input aria-label="상세주소" onChange={(event) => onChange('addressLine2', event.target.value)} value={form.addressLine2} /></AccountField>
          </AccountFormSection>
          <AccountFormSection title="배송 정보">
            <label className="account-checkbox"><input checked={form.usePrimaryContactForDelivery} onChange={(event) => onChange('usePrimaryContactForDelivery', event.target.checked)} type="checkbox" />택배 수령인에 기본 담당자 정보 사용</label>
            <label className="account-checkbox"><input checked={form.usePrimaryAddressForDelivery} onChange={(event) => onChange('usePrimaryAddressForDelivery', event.target.checked)} type="checkbox" />택배 주소에 기본 주소 사용</label>
            {form.usePrimaryContactForDelivery && <div className="account-form-info">수령인과 연락처는 약사명·휴대전화(없으면 대표전화)를 사용합니다. 체크를 해제하면 복사된 값부터 별도로 입력할 수 있습니다.</div>}
            {!form.usePrimaryContactForDelivery && <div className="account-form-row"><AccountField error={fieldErrors.deliveryRecipientName} label="택배 수령인"><input aria-label="택배 수령인" onChange={(event) => onChange('deliveryRecipientName', event.target.value)} value={form.deliveryRecipientName} /></AccountField><AccountField error={fieldErrors.deliveryPhone} label="택배 연락처"><input aria-label="택배 연락처" onChange={(event) => onChange('deliveryPhone', event.target.value)} value={form.deliveryPhone} /></AccountField></div>}
            {!form.usePrimaryAddressForDelivery && <><div className="account-form-row account-address-row"><AccountField error={fieldErrors.deliveryPostalCode} label="택배 우편번호"><input aria-label="택배 우편번호" onChange={(event) => onChange('deliveryPostalCode', event.target.value)} value={form.deliveryPostalCode} /></AccountField><AccountField error={fieldErrors.deliveryAddressLine1} label="택배 주소"><input aria-label="택배 주소" onChange={(event) => onChange('deliveryAddressLine1', event.target.value)} value={form.deliveryAddressLine1} /></AccountField></div><AccountField error={fieldErrors.deliveryAddressLine2} label="택배 상세주소"><input aria-label="택배 상세주소" onChange={(event) => onChange('deliveryAddressLine2', event.target.value)} value={form.deliveryAddressLine2} /></AccountField></>}
          </AccountFormSection>
          <AccountFormSection title="담당자 · 방문 및 수금 기본값">
            {creating && !hasRole('admin') ? <div className="account-form-info">담당자: <strong>{session?.user.displayName}</strong> · 본인 담당 거래처로 등록됩니다.</div> : creating ? <AccountField error={fieldErrors.ownerUserId} label="담당자" required><select aria-label="담당자" onChange={(event) => onChange('ownerUserId', event.target.value)} value={form.ownerUserId}><option value="">담당자 선택</option>{salesUsers.map((user) => <option key={user.id} value={user.id}>{user.displayName}</option>)}</select><small>현재 업무를 담당할 영업 담당자를 선택해 주세요.</small></AccountField> : <div className="account-form-info">담당자는 이 화면에서 변경할 수 없습니다. 상세 화면의 <strong>담당자 이관</strong>에서 미수금 확인과 함께 변경해 주세요.</div>}
            <div className="account-form-row account-finance-row"><AccountField error={fieldErrors.visitFrequencyCode} label="방문주기"><select aria-label="방문주기" onChange={(event) => onChange('visitFrequencyCode', event.target.value)} value={form.visitFrequencyCode}><option value="">미지정</option><option value="weekly">주 1회</option><option value="twice_monthly">월 2회</option><option value="monthly">월 1회</option><option value="ad_hoc">비정기</option></select></AccountField><AccountField error={fieldErrors.defaultPaymentAmount} label="기본 수금액"><input aria-label="기본 수금액" min="0" onChange={(event) => onChange('defaultPaymentAmount', event.target.value)} placeholder="예: 20000" step="1" type="number" value={form.defaultPaymentAmount} /><small>판매 시 기본 수금액을 우선 추천합니다. 미설정이면 최근 유효 수금액, 이력도 없으면 이번 순판매금액을 사용합니다. 0원 설정도 유지합니다.</small></AccountField><AccountField error={fieldErrors.creditLimit} label="미수금 한도"><input aria-label="미수금 한도" min="0" onChange={(event) => onChange('creditLimit', event.target.value)} placeholder="예: 500000" step="1" type="number" value={form.creditLimit} /><small>미입력 또는 0은 한도 없음입니다. 한도 이상이면 신규 판매·택배·납품 확정이 제한됩니다.</small></AccountField></div>
            <AccountField error={fieldErrors.shareMessageTemplate} label="거래내역 공유 문구"><textarea aria-label="거래내역 공유 문구" maxLength={2000} onChange={(event) => onChange('shareMessageTemplate', event.target.value)} placeholder="비워 두면 회사 기본 문구를 사용합니다" rows={2} value={form.shareMessageTemplate} /></AccountField>
            <AccountField error={fieldErrors.memo} label="메모"><textarea aria-label="메모" maxLength={2000} onChange={(event) => onChange('memo', event.target.value)} rows={2} value={form.memo} /></AccountField>
            <div className="account-form-readonly-note">미수금과 변경 이력은 거래와 담당자 변경에 따라 자동으로 반영됩니다.</div>
          </AccountFormSection>
        </div>
        <footer><span>필수 항목을 채우면 저장할 수 있습니다.</span><button className="cancel" onClick={onClose} type="button">취소</button><button className="save" disabled={saving} type="submit">{saving ? '저장 중…' : '저장'}</button></footer>
      </form>
    </div>
  )
}

function AccountFormSection({ children, title }: { children: ReactNode; title: string }) {
  return <section className="account-form-section"><h3>{title}</h3><div>{children}</div></section>
}

function AccountField({ children, error, label, required = false }: { children: ReactNode; error?: string; label: string; required?: boolean }) {
  return <label className={`account-form-field ${error ? 'has-error' : ''}`}><span>{label}{required && <b> *</b>}</span>{children}{error && <em>{error}</em>}</label>
}

function AccountStatus({ status }: { status: string }) {
  return <span className={`account-status ${status === 'active' ? 'active' : 'inactive'}`}><i />{status === 'active' ? '활성' : '비활성'}</span>
}

function CreditLimitStatus({ account, expanded = false }: { account: Account; expanded?: boolean }) {
  const limit = account.creditLimit ?? 0
  if (limit <= 0) return <small className={`account-limit-status none${expanded ? ' expanded' : ''}`}>한도 없음</small>
  const exceeded = account.currentReceivableBalance > limit
  const reached = account.currentReceivableBalance === limit
  const label = exceeded ? `한도 초과 · ${formatCurrency(limit)}` : reached ? `한도 도달 · ${formatCurrency(limit)}` : `한도 정상 · ${formatCurrency(limit)}`
  return <small className={`account-limit-status ${exceeded ? 'exceeded' : reached ? 'reached' : 'normal'}${expanded ? ' expanded' : ''}`}>{label}</small>
}

interface AccountForm {
  code: string
  ownerUserId: string
  name: string
  businessRegistrationNumber: string
  pharmacyLicenseNumber: string
  businessType: string
  businessItem: string
  licenseNumber: string
  email: string
  primaryContactName: string
  phone: string
  mobilePhone: string
  addressLine1: string
  addressLine2: string
  postalCode: string
  deliveryRecipientName: string
  deliveryPhone: string
  deliveryAddressLine1: string
  deliveryAddressLine2: string
  deliveryPostalCode: string
  usePrimaryContactForDelivery: boolean
  usePrimaryAddressForDelivery: boolean
  visitFrequencyCode: string
  defaultPaymentAmount: string
  creditLimit: string
  shareMessageTemplate: string
  memo: string
  status: string
}

type AccountFieldErrors = Partial<Record<keyof AccountForm, string>>
const accountTabs = [['details', '기본 정보'], ['contact', '연락처 및 주소'], ['delivery', '배송 정보'], ['owner', '담당자'], ['products', '취급 제품 및 가격'], ['visits', '방문 일정'], ['transfer', '이관 이력'], ['system', '시스템 정보'], ['history', '변경 이력']] as const
type AccountTab = typeof accountTabs[number][0]

const emptyForm: AccountForm = {
  code: '', ownerUserId: '', name: '', businessRegistrationNumber: '', pharmacyLicenseNumber: '', businessType: '', businessItem: '', licenseNumber: '', email: '', primaryContactName: '', phone: '', mobilePhone: '', addressLine1: '', addressLine2: '', postalCode: '', deliveryRecipientName: '', deliveryPhone: '', deliveryAddressLine1: '', deliveryAddressLine2: '', deliveryPostalCode: '', usePrimaryContactForDelivery: true, usePrimaryAddressForDelivery: true, visitFrequencyCode: '', defaultPaymentAmount: '', creditLimit: '', shareMessageTemplate: '', memo: '', status: 'active',
}

function toForm(account: Account): AccountForm {
  return {
    code: account.code, ownerUserId: account.ownerUserId, name: account.name, businessRegistrationNumber: account.businessRegistrationNumber ?? '', pharmacyLicenseNumber: account.pharmacyLicenseNumber ?? '', businessType: account.businessType ?? '', businessItem: account.businessItem ?? '', licenseNumber: account.licenseNumber ?? '', email: account.email ?? '', primaryContactName: account.primaryContactName ?? '', phone: account.phone ?? '', mobilePhone: account.mobilePhone ?? '', addressLine1: account.addressLine1 ?? '', addressLine2: account.addressLine2 ?? '', postalCode: account.postalCode ?? '', deliveryRecipientName: account.deliveryRecipientName ?? '', deliveryPhone: account.deliveryPhone ?? '', deliveryAddressLine1: account.deliveryAddressLine1 ?? '', deliveryAddressLine2: account.deliveryAddressLine2 ?? '', deliveryPostalCode: account.deliveryPostalCode ?? '', usePrimaryContactForDelivery: account.usePrimaryContactForDelivery, usePrimaryAddressForDelivery: account.usePrimaryAddressForDelivery, visitFrequencyCode: account.visitFrequencyCode ?? '', defaultPaymentAmount: account.defaultPaymentAmount == null ? '' : String(account.defaultPaymentAmount), creditLimit: account.creditLimit == null ? '' : String(account.creditLimit), shareMessageTemplate: account.shareMessageTemplate ?? '', memo: account.memo ?? '', status: account.status,
  }
}

function validateAccountForm(form: AccountForm, accounts: Account[], currentAccountId: string | null): AccountFieldErrors {
  const errors: AccountFieldErrors = {}
  const registrationNumber = digits(form.businessRegistrationNumber)
  const paymentAmount = Number(form.defaultPaymentAmount)
  const creditLimit = Number(form.creditLimit)
  const comparableAccounts = accounts.filter((account) => account.id !== currentAccountId)
  if (!form.name.trim()) errors.name = '거래처명을 입력해 주세요.'
  if (!form.ownerUserId) errors.ownerUserId = '담당자를 선택해 주세요.'
  if (registrationNumber && registrationNumber.length !== 10) errors.businessRegistrationNumber = '사업자등록번호는 숫자 10자리여야 합니다.'
  else if (registrationNumber && comparableAccounts.some((account) => digits(account.businessRegistrationNumber ?? '') === registrationNumber)) errors.businessRegistrationNumber = '이미 등록된 사업자등록번호입니다.'
  if (form.pharmacyLicenseNumber.trim() && comparableAccounts.some((account) => account.pharmacyLicenseNumber?.toLowerCase() === form.pharmacyLicenseNumber.trim().toLowerCase())) errors.pharmacyLicenseNumber = '이미 등록된 요양기관기호입니다.'
  const email = form.email.trim()
  if (email.length > 254 || (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) errors.email = '올바른 이메일 주소를 입력해 주세요.'
  if (!form.phone.trim() && !form.mobilePhone.trim()) errors.phone = '대표전화와 휴대전화 중 하나 이상 입력해 주세요.'
  if (form.usePrimaryContactForDelivery && !form.primaryContactName.trim()) errors.primaryContactName = '기본 담당자 정보를 사용하려면 약사명을 입력해 주세요.'
  if (form.usePrimaryContactForDelivery && !form.mobilePhone.trim() && !form.phone.trim()) errors.mobilePhone = '기본 담당자 정보를 사용하려면 연락처를 입력해 주세요.'
  if (form.usePrimaryAddressForDelivery && !form.postalCode.trim()) errors.postalCode = '기본 주소를 사용하려면 우편번호를 입력해 주세요.'
  if (form.usePrimaryAddressForDelivery && !form.addressLine1.trim()) errors.addressLine1 = '기본 주소를 사용하려면 주소를 입력해 주세요.'
  if (form.defaultPaymentAmount !== '' && (!Number.isInteger(paymentAmount) || paymentAmount < 0)) errors.defaultPaymentAmount = '기본 수금액은 0 이상의 원 단위 금액이어야 합니다.'
  if (form.creditLimit !== '' && (!Number.isInteger(creditLimit) || creditLimit < 0)) errors.creditLimit = '미수금 한도는 0 이상의 원 단위 금액이어야 합니다.'
  return errors
}

function mapApiField(field: string): keyof AccountForm {
  const fields = new Set<keyof AccountForm>(Object.keys(emptyForm) as Array<keyof AccountForm>)
  return fields.has(field as keyof AccountForm) ? field as keyof AccountForm : 'name'
}

function nullable(value: string) { const normalized = value.trim(); return normalized === '' ? null : normalized }
function nullableDigits(value: string) { const normalized = digits(value); return normalized === '' ? null : normalized }
function digits(value: string) { return value.replace(/\D/g, '') }
function nextAccountCode(codes: string[]) { const max = codes.reduce((current, code) => { const match = /^ACC-(\d+)$/.exec(code.trim()); return match ? Math.max(current, Number(match[1])) : current }, 0); return `ACC-${String(max + 1).padStart(4, '0')}` }
function accountTab(value: string | null): AccountTab { return accountTabs.find(([tab]) => tab === value)?.[0] ?? 'details' }
function visitFrequencyLabel(value: Account['visitFrequencyCode']) { const labels: Partial<Record<NonNullable<Account['visitFrequencyCode']>, string>> = { weekly: '주 1회', twice_monthly: '월 2회', monthly: '월 1회', ad_hoc: '비정기' }; return value ? labels[value] ?? '미지정' : '미지정' }
function accountRegion(address: string | null) { const [province = '—', district = '—'] = address?.trim().split(/\s+/) ?? []; return { province, district } }
function rangeLabel(total: number, page: number) { if (total === 0) return '0건 중 0건'; const from = (page - 1) * LIST_PAGE_SIZE + 1; const to = Math.min(page * LIST_PAGE_SIZE, total); return `${total}건 중 ${from}–${to}건` }

function listPath(searchParams: URLSearchParams) {
  const next = new URLSearchParams(searchParams); next.delete('edit'); next.delete('tab'); const query = next.toString(); return `/admin/accounts${query ? `?${query}` : ''}`
}

function accountDetailPath(accountId: string, searchParams: URLSearchParams) {
  const next = new URLSearchParams(searchParams); next.delete('edit'); next.delete('tab'); const query = next.toString(); return `/admin/accounts/${accountId}${query ? `?${query}` : ''}`
}

function formatRegistrationNumber(value: string | null) { if (!value || value.length !== 10) return value ?? '—'; return `${value.slice(0, 3)}-${value.slice(3, 5)}-${value.slice(5)}` }
function formatAddress(postalCode: string | null, addressLine1: string | null, addressLine2: string | null) { const address = [addressLine1, addressLine2].filter(Boolean).join(' '); return [postalCode ? `(${postalCode})` : null, address || null].filter(Boolean).join(' ') || '—' }
