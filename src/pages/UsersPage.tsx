import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import type {
  ChangeAdminUserStatusRequest,
  CreateAdminUserRequest,
  ManageAdminUserInvitationRequest,
  ReplaceAdminUserRolesRequest,
  UnlockAdminUserRequest,
  UpdateAdminUserProfileRequest,
} from '../api/generated'
import { api, ApiError, ApiTransportError } from '../api/client'
import type { AdminUser, Role, Supplier } from '../api/types'
import { useApiQuery } from '../api/useApiQuery'
import { useApiPagedQuery } from '../api/useApiPagedQuery'
import { changeProductManagementCapability } from '../auth/productManagementApi'
import { useAuth } from '../auth/authContextState'
import { changeAdminUserCentralInventoryCountCapability } from '../inventory/inventoryCountApi'
import { AuditActionDialog } from '../shared/AuditActionDialog'
import { AuditHistoryPanel } from '../shared/AuditHistoryPanel'
import { PageHeader } from '../shared/PageHeader'
import { QueryState } from '../shared/QueryState'
import { formatDate } from '../shared/format'
import { useDialogFocus } from '../shared/useDialogFocus'
import { useUserMutation } from './useUserMutation'
import '../styles/admin-users-pagination.css'

type UserAction =
  | 'roles'
  | 'central-count'
  | 'product-management'
  | 'activate'
  | 'deactivate'
  | 'unlock'
  | 'invite-send'
  | 'invite-resend'
  | 'invite-cancel'
type DetailTab = 'account' | 'roles' | 'business' | 'security' | 'audit'

const availableRoles: Array<{ value: Role; label: string; description: string }> = [
  { value: 'admin', label: '관리자', description: '기준정보와 운영 정책 관리, 사용자·권한 관리' },
  { value: 'sales_rep', label: '영업 담당자', description: '담당 약국 현장 업무, 본인 차량·매입·판매·수금 업무' },
  { value: 'supplier', label: '매입처 담당자', description: '연결된 매입처의 출고요청 처리. 다른 Tenant·다른 매입처 접근 불가' },
]

const baseTabs: Array<{ value: DetailTab; label: string }> = [
  { value: 'account', label: '계정 정보' },
  { value: 'roles', label: '역할 및 접근 권한' },
  { value: 'business', label: '사업자정보' },
  { value: 'security', label: '보안 및 초대' },
  { value: 'audit', label: '변경 이력' },
]

export function UsersPage() {
  const { hasRole, requestContext, session } = useAuth()
  const navigate = useNavigate()
  const { resourceId } = useParams()
  const [searchParams, setSearchParams] = useSearchParams()
  const search = searchParams.get('q') ?? ''
  const roleFilter = searchParams.get('role') ?? ''
  const statusFilter = searchParams.get('status') ?? ''
  const page = userListPage(searchParams.get('page'))
  const selectedId = resourceId && resourceId !== 'new' ? resourceId : null
  const creating = resourceId === 'new'
  const previewing = searchParams.get('preview') === 'email'
  const pendingAction = userAction(searchParams.get('action'))
  const [activeTab, setActiveTab] = useState<DetailTab>(userTab(searchParams.get('tab')))
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [conflict, setConflict] = useState(false)
  const [accountForm, setAccountForm] = useState<AccountForm>(emptyAccountForm)
  const [businessForm, setBusinessForm] = useState<BusinessForm>(emptyBusinessForm)
  const [createForm, setCreateForm] = useState<CreateForm>(emptyCreateForm)
  const [businessOpen, setBusinessOpen] = useState(false)
  const [draftRoles, setDraftRoles] = useState<Role[]>([])
  const [roleSupplierId, setRoleSupplierId] = useState('')
  const [supplierSearch, setSupplierSearch] = useState('')
  const [emailChangeTarget, setEmailChangeTarget] = useState<string | null>(null)
  const [emailChangeForm, setEmailChangeForm] = useState({ email: '', reason: '' })

  const requestPath = useMemo(() => {
    const params = new URLSearchParams({ page: String(page), page_size: '20', sort: 'name,asc' })
    if (search.trim()) params.set('query', search.trim())
    if (roleFilter) params.set('role', roleFilter)
    if (statusFilter) params.set('status', statusFilter)
    return `/api/v1/admin/users?${params.toString()}`
  }, [page, roleFilter, search, statusFilter])
  const query = useApiQuery<AdminUser[]>(hasRole('admin') && !creating ? requestPath : null)
  const selectedQuery = useApiQuery<AdminUser>(hasRole('admin') && selectedId ? `/api/v1/admin/users/${selectedId}` : null)
  const suppliersQuery = useApiPagedQuery<Supplier>(hasRole('admin') ? '/api/v1/suppliers?size=100' : null)
  const users = query.data ?? []
  const suppliers = suppliersQuery.data ?? []
  const selected = selectedId ? selectedQuery.data?.id === selectedId ? selectedQuery.data : null : users[0] ?? null
  const emailChangeOpen = Boolean(selected && selected.id === emailChangeTarget)
  const actorIdentity = `${session?.tenant.id}:${session?.user.id}`
  const detailError = selectedQuery.error ?? (selectedId && selectedQuery.data && !selected ? '사용자 상세 응답을 확인할 수 없습니다. 다시 불러와 주세요.' : null)
  const totalUsers = query.meta?.totalElements ?? users.length
  const totalPages = Math.max(1, query.meta?.totalPages ?? 1)
  const pageOutsideResults = !creating && !query.loading && !query.error && Boolean(query.meta) && page >= totalPages
  const mutationScope = `${creating ? 'new' : selectedId ?? selected?.id ?? 'list'}:${searchParams}:${emailChangeOpen}`
  const mutation = useUserMutation(mutationScope, requestContext)
  async function reloadUsers() { await Promise.all([query.reload(), selectedQuery.reload()]) }
  const tabs = selected?.roles.includes('sales_rep')
    ? baseTabs
    : baseTabs.filter((tab) => tab.value !== 'business')

  useEffect(() => { setBusy(false); setActionError(null); setConflict(false) }, [mutationScope, requestContext])
  useEffect(() => {
    setEmailChangeTarget(null)
    setEmailChangeForm({ email: '', reason: '' })
    setSupplierSearch('')
    setCreateForm(emptyCreateForm)
    setBusinessOpen(false)
  }, [selectedId, creating, actorIdentity])

  useEffect(() => {
    if (!pageOutsideResults) return
    const next = new URLSearchParams(searchParams)
    if (totalPages === 1) next.delete('page')
    else next.set('page', String(totalPages - 1))
    setSearchParams(next, { replace: true })
  }, [pageOutsideResults, searchParams, setSearchParams, totalPages])

  useEffect(() => {
    if (!selected) return
    setAccountForm({ name: selected.name, phone: selected.phone ?? '', reason: '' })
    setBusinessForm(toBusinessForm(selected))
    setDraftRoles(selected.roles)
    setRoleSupplierId(selected.supplierId ?? '')
    setActionError(null)
    setConflict(false)
  }, [selected])

  useEffect(() => {
    const requested = userTab(searchParams.get('tab'))
    if (requested === 'business' && selected && !selected.roles.includes('sales_rep')) {
      setActiveTab('account')
      return
    }
    setActiveTab(requested)
  }, [searchParams, selected])

  if (!hasRole('admin')) {
    return (
      <main className="page admin-user-permission" data-screen="ADM-USR-V2-PERMISSION">
        <PageHeader eyebrow="접근 제한" title="사용자 및 권한" description="관리자만 사용자와 권한을 관리할 수 있습니다." />
        <QueryState error="이 화면을 볼 권한이 없습니다." loading={false} variant="permission" />
      </main>
    )
  }

  const updateProfile = async (user: AdminUser, body: UpdateAdminUserProfileRequest) => {
    if (!requestContext) return
    const operation = mutation.begin()
    if (!operation) return
    setBusy(true)
    setActionError(null)
    setConflict(false)
    try {
      await api.put<AdminUser, UpdateAdminUserProfileRequest>(
        `/api/v1/admin/users/${user.id}`,
        requestContext,
        body,
      )
      if (!operation.isCurrent()) return
      await reloadUsers()
      if (!operation.isCurrent()) return
      updateLocationParam('edit', null, true)
    } catch (caught) {
      if (operation.isCurrent()) handleError(caught, '사용자 정보를 저장하지 못했습니다.')
    } finally {
      operation.finish()
      if (operation.isCurrent()) setBusy(false)
    }
  }

  const saveAccount = async (event: FormEvent) => {
    event.preventDefault()
    if (!selected) return
    await updateProfile(selected, {
      versionToken: selected.versionToken,
      name: accountForm.name.trim(),
      phone: nullable(accountForm.phone),
      email: selected.email ?? selected.loginId,
      businessName: selected.businessName,
      registrationNo: selected.registrationNo,
      businessType: selected.businessType,
      businessItem: selected.businessItem,
      representativeName: selected.representativeName,
      postalCode: selected.postalCode,
      address1: selected.address1,
      address2: selected.address2,
      supplierId: selected.supplierId,
      reason: accountForm.reason.trim(),
    })
  }

  const saveBusiness = async (event: FormEvent) => {
    event.preventDefault()
    if (!selected) return
    await updateProfile(selected, {
      versionToken: selected.versionToken,
      name: selected.name,
      phone: selected.phone,
      email: selected.email ?? selected.loginId,
      businessName: nullable(businessForm.businessName),
      registrationNo: nullable(businessForm.registrationNo),
      businessType: nullable(businessForm.businessType),
      businessItem: nullable(businessForm.businessItem),
      representativeName: nullable(businessForm.representativeName),
      postalCode: nullable(businessForm.postalCode),
      address1: nullable(businessForm.address1),
      address2: nullable(businessForm.address2),
      supplierId: selected.supplierId,
      reason: businessForm.reason.trim(),
    })
  }

  const changeEmail = async (event: FormEvent) => {
    event.preventDefault()
    if (!selected || !requestContext) return
    const operation = mutation.begin()
    if (!operation) return
    setBusy(true)
    setActionError(null)
    setConflict(false)
    try {
      await api.put<AdminUser, { versionToken: number; email: string; reason: string }>(
        `/api/v1/admin/users/${selected.id}/email`,
        requestContext,
        {
          versionToken: selected.versionToken,
          email: emailChangeForm.email.trim(),
          reason: emailChangeForm.reason.trim(),
        },
      )
      if (!operation.isCurrent()) return
      await reloadUsers()
      if (!operation.isCurrent()) return
      setEmailChangeTarget(null)
      setEmailChangeForm({ email: '', reason: '' })
    } catch (caught) {
      if (operation.isCurrent()) handleError(caught, '이메일 ID를 변경하지 못했습니다.')
    } finally {
      operation.finish()
      if (operation.isCurrent()) setBusy(false)
    }
  }

  const createUser = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!requestContext) return
    const operation = mutation.begin()
    if (!operation) return
    const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null
    const sendInvitation = submitter?.value !== 'create-only'
    setBusy(true)
    setActionError(null)
    try {
      const body: CreateAdminUserRequest = {
        name: createForm.name.trim(),
        phone: nullable(createForm.phone),
        email: createForm.email.trim(),
        businessName: nullable(createForm.businessName),
        registrationNo: nullable(createForm.registrationNo),
        businessType: nullable(createForm.businessType),
        businessItem: nullable(createForm.businessItem),
        representativeName: nullable(createForm.representativeName),
        postalCode: nullable(createForm.postalCode),
        address1: nullable(createForm.address1),
        address2: nullable(createForm.address2),
        supplierId: createForm.roles.includes('supplier') ? nullable(createForm.supplierId) : null,
        roles: createForm.roles,
        sendInvitation,
        reason: createForm.reason.trim(),
      }
      const response = await api.post<AdminUser, CreateAdminUserRequest>(
        '/api/v1/admin/users',
        requestContext,
        body,
        { idempotencyKey: operation.idempotencyKey(body) },
      )
      operation.acknowledge()
      if (!operation.isCurrent()) return
      setCreateForm(emptyCreateForm)
      navigate(`/admin/users/${response.data.id}?tab=security`, { replace: true })
    } catch (caught) {
      if (operation.isCurrent()) handleError(caught, '사용자를 등록하지 못했습니다.')
    } finally {
      operation.finish()
      if (operation.isCurrent()) setBusy(false)
    }
  }

  const performAction = async (reason: string) => {
    if (!selected || !requestContext || !pendingAction) return
    const operation = mutation.begin()
    if (!operation) return
    setBusy(true)
    setActionError(null)
    setConflict(false)
    try {
      if (pendingAction === 'roles') {
        const body: ReplaceAdminUserRolesRequest = {
          versionToken: selected.versionToken,
          roles: draftRoles,
          supplierId: draftRoles.includes('supplier') ? nullable(roleSupplierId) : null,
          reason,
        }
        await api.put<AdminUser, ReplaceAdminUserRolesRequest>(
          `/api/v1/admin/users/${selected.id}/roles`, requestContext, body,
        )
      } else if (pendingAction === 'central-count') {
        await changeAdminUserCentralInventoryCountCapability(
          requestContext,
          selected.id,
          {
            versionToken: selected.versionToken,
            enabled: !selected.centralInventoryCountEnabled,
            reason,
          },
        )
      } else if (pendingAction === 'product-management') {
        await changeProductManagementCapability(requestContext, selected.id, { versionToken: selected.versionToken, enabled: !selected.productManagementEnabled, reason })
      } else if (pendingAction === 'activate' || pendingAction === 'deactivate') {
        const body: ChangeAdminUserStatusRequest = {
          versionToken: selected.versionToken,
          status: pendingAction === 'activate' ? 'active' : 'inactive',
          reason,
        }
        await api.put<AdminUser, ChangeAdminUserStatusRequest>(
          `/api/v1/admin/users/${selected.id}/status`, requestContext, body,
        )
      } else if (pendingAction === 'unlock') {
        const body: UnlockAdminUserRequest = { versionToken: selected.versionToken, reason }
        await api.post<AdminUser, UnlockAdminUserRequest>(
          `/api/v1/admin/users/${selected.id}/unlock`, requestContext, body,
          { idempotencyKey: operation.idempotencyKey({ action: pendingAction, body }) },
        )
      } else {
        const body: ManageAdminUserInvitationRequest = { versionToken: selected.versionToken, reason }
        const options = { idempotencyKey: operation.idempotencyKey({ action: pendingAction, body }) }
        if (pendingAction === 'invite-resend') {
          await api.post<AdminUser, ManageAdminUserInvitationRequest>(
            `/api/v1/admin/users/${selected.id}/invitations/resend`, requestContext, body, options,
          )
        } else if (pendingAction === 'invite-cancel') {
          await api.post<AdminUser, ManageAdminUserInvitationRequest>(
            `/api/v1/admin/users/${selected.id}/invitations/cancel`, requestContext, body, options,
          )
        } else {
          await api.post<AdminUser, ManageAdminUserInvitationRequest>(
            `/api/v1/admin/users/${selected.id}/invitations`, requestContext, body, options,
          )
        }
      }
      operation.acknowledge()
      if (!operation.isCurrent()) return
      await reloadUsers()
      if (!operation.isCurrent()) return
      updateLocationParam('action', null, true)
    } catch (caught) {
      if (operation.isCurrent()) handleError(caught, '요청을 처리하지 못했습니다.')
    } finally {
      operation.finish()
      if (operation.isCurrent()) setBusy(false)
    }
  }

  const handleError = (caught: unknown, fallback: string) => {
    setConflict(caught instanceof ApiError && caught.isConflict)
    setActionError(errorMessage(caught, fallback))
  }

  const openAction = (action: UserAction) => {
    setActionError(null)
    setConflict(false)
    updateLocationParam('action', action)
  }

  const selectTab = (tab: DetailTab) => {
    setActiveTab(tab)
    updateLocationParam('tab', tab)
  }

  if (previewing) {
    return (
      <InvitationEmailPreviewPage
        email={creating ? createForm.email : selected?.email ?? selected?.loginId ?? ''}
        name={creating ? createForm.name : selected?.name ?? ''}
        onBack={() => updateLocationParam('preview', null)}
      />
    )
  }

  if (creating) {
    return (
      <UserCreatePage
        busy={busy}
        businessOpen={businessOpen}
        error={actionError}
        form={createForm}
        onBack={() => navigate('/admin/users')}
        onBusinessToggle={() => setBusinessOpen((value) => !value)}
        onChange={setCreateForm}
        onPreview={() => updateLocationParam('preview', 'email')}
        onSubmit={createUser}
        suppliers={suppliers}
      />
    )
  }

  return (
    <main className="admin-users-v2" data-screen="ADM-USR-V2-LIST-1440">
      <section className="admin-user-workspace">
        <aside className="admin-user-master">
          <div className="admin-user-master-head">
            <div className="admin-user-heading-row"><h1>사용자 및 권한</h1><span>{totalUsers.toLocaleString('ko-KR')}명</span></div>
            <button className="primary-button admin-user-create-button" onClick={() => navigate('/admin/users/new')} type="button">사용자 등록 및 초대</button>
            <label htmlFor="admin-user-search">사용자 검색</label>
            <input id="admin-user-search" onChange={(event) => updateLocationParam('q', event.target.value || null)} placeholder="이름, 이메일, 전화번호, 매입처명" value={search} />
            <div className="admin-user-filters">
              <label>역할<select aria-label="역할" onChange={(event) => updateLocationParam('role', event.target.value || null)} value={roleFilter}><option value="">전체 역할</option>{availableRoles.map((role) => <option key={role.value} value={role.value}>{role.label}</option>)}</select></label>
              <label>계정 상태<select aria-label="계정 상태" onChange={(event) => updateLocationParam('status', event.target.value || null)} value={statusFilter}><option value="">전체 상태</option><option value="pending_activation">활성화 대기</option><option value="active">사용 중</option><option value="locked">잠김</option><option value="inactive">사용 중지</option></select></label>
            </div>
          </div>
          <UserListState
            error={query.error ?? suppliersQuery.error}
            filtered={Boolean(search || roleFilter || statusFilter)}
            loading={query.loading || pageOutsideResults || suppliersQuery.loading}
            onClear={() => setSearchParams(new URLSearchParams(), { replace: true })}
            onCreate={() => navigate('/admin/users/new')}
            onRetry={() => void Promise.all([query.reload(), suppliersQuery.reload()])}
            users={users}
          >
            <div className="admin-user-rows">
              {users.map((user) => {
                const supplier = suppliers.find((item) => item.id === user.supplierId)
                return (
                  <button className={selected?.id === user.id ? 'selected' : ''} key={user.id} onClick={() => navigate(`/admin/users/${user.id}?${preservedListParams(searchParams)}`)} type="button">
                    <span className="admin-user-row-title"><strong>{user.name}</strong><AccountBadge status={user.status} />{invitationWarningBadge(user)}</span>
                    <span className="admin-user-row-email">{user.email ?? user.loginId}</span>
                    <span className="admin-user-row-meta">{user.roles.map(roleLabel).join(' · ')}{supplier ? ` · ${supplier.name}` : ''}</span>
                  </button>
                )
              })}
            </div>
          </UserListState>
          {totalPages > 1 && !pageOutsideResults && !query.error && <nav className="admin-user-pagination" aria-label="사용자 목록 페이지"><span>{page + 1} / {totalPages}페이지</span><button aria-label="이전 사용자 목록" disabled={page === 0 || query.loading} onClick={() => updateLocationParam('page', page === 1 ? null : String(page - 1))} type="button">이전</button><button aria-label="다음 사용자 목록" disabled={page + 1 >= totalPages || query.loading} onClick={() => updateLocationParam('page', String(page + 1))} type="button">다음</button></nav>}
        </aside>

        <section className="admin-user-detail-area">
          {selectedId && <QueryState error={detailError} correlationId={selectedQuery.correlationId} loading={selectedQuery.loading} onRetry={() => void selectedQuery.reload()} />}
          {!selectedId && !selected && !query.loading && users.length > 0 && <div className="admin-user-detail-placeholder">좌측에서 사용자를 선택하면 상세 정보가 표시됩니다.</div>}
          {selected && (
            <>
              {conflict && <div className="admin-user-banner warning" role="alert"><span><strong>현재 정보로 요청을 완료할 수 없습니다.</strong> 최신 정보를 불러온 뒤 다시 확인해 주세요.</span><button onClick={() => void reloadUsers()} type="button">최신 정보 불러오기</button></div>}
              {selected.status === 'pending_activation' && selected.invitation?.status === 'failed' && <div className="admin-user-banner danger" role="alert"><span>{invitationFailureDescription(selected)}</span><button onClick={() => openAction('invite-resend')} type="button">다시 발송</button></div>}
              <UserDetailHeader onAction={openAction} onEdit={() => { selectTab('account'); updateLocationParam('edit', 'account') }} onTab={selectTab} selected={selected} supplier={suppliers.find((item) => item.id === selected.supplierId)} tab={activeTab} tabs={tabs} />
              <div className="admin-user-tab-content">
                {activeTab === 'account' && <AccountTab busy={busy} editing={searchParams.get('edit') === 'account'} error={actionError} form={accountForm} onCancel={() => updateLocationParam('edit', null)} onChange={setAccountForm} onEdit={() => updateLocationParam('edit', 'account')} onEmailChange={() => { setActionError(null); setEmailChangeForm({ email: '', reason: '' }); setEmailChangeTarget(selected.id) }} onSubmit={saveAccount} selected={selected} supplier={suppliers.find((item) => item.id === selected.supplierId)} />}
                {activeTab === 'roles' && <RolesTab draftRoles={draftRoles} onCentralCountChange={() => openAction('central-count')} onProductManagementChange={() => openAction('product-management')} onChange={(roles) => { setDraftRoles(roles); if (!roles.includes('supplier')) setRoleSupplierId('') }} onReset={() => { setDraftRoles(selected.roles); setRoleSupplierId(selected.supplierId ?? '') }} onSave={() => openAction('roles')} onSupplierChange={setRoleSupplierId} onSupplierSearch={setSupplierSearch} selected={selected} supplierId={roleSupplierId} supplierSearch={supplierSearch} suppliers={suppliers} />}
                {activeTab === 'business' && selected.roles.includes('sales_rep') && <BusinessTab busy={busy} editing={searchParams.get('edit') === 'business'} error={actionError} form={businessForm} onCancel={() => updateLocationParam('edit', null)} onChange={setBusinessForm} onEdit={() => updateLocationParam('edit', 'business')} onSubmit={saveBusiness} user={selected} />}
                {activeTab === 'security' && <SecurityTab onAction={openAction} onPreview={() => updateLocationParam('preview', 'email')} user={selected} users={users} />}
                {activeTab === 'audit' && <AuditTab userId={selected.id} />}
              </div>
            </>
          )}
        </section>
      </section>

      <AuditActionDialog key={`${selected?.id}:${pendingAction}`} busy={busy} confirmDisabled={!selected || selectedQuery.loading} confirmLabel={actionLabel(pendingAction)} danger={pendingAction === 'deactivate' || pendingAction === 'invite-cancel'} description={actionDescription(pendingAction, selected ?? undefined)} error={actionError} onCancel={() => { updateLocationParam('action', null); setActionError(null) }} onConfirm={performAction} open={pendingAction !== null && Boolean(selected)} title={`${selected?.name ?? '사용자'} ${actionLabel(pendingAction)}`}>
        {pendingAction === 'roles' && <p className="audit-dialog-summary">{draftRoles.map(roleLabel).join(' · ')}{roleSupplierId ? ` · ${suppliers.find((item) => item.id === roleSupplierId)?.name ?? ''}` : ''}</p>}
        {pendingAction === 'product-management' && <p className="audit-dialog-summary">제품관리 {selected?.productManagementEnabled ? '권한 회수' : '권한 부여'}</p>}
        {pendingAction === 'central-count' && <p className="audit-dialog-summary">중앙 창고 재고 실사 {selected?.centralInventoryCountEnabled ? '사용 중지' : '사용 허용'}</p>}
      </AuditActionDialog>
      {emailChangeOpen && selected && <UserEmailChangeDialog key={selected.id} selected={selected} busy={busy} error={actionError} form={emailChangeForm} onChange={setEmailChangeForm} onSubmit={changeEmail} onCancel={() => { setEmailChangeTarget(null); setActionError(null) }} />}
    </main>
  )

  function updateLocationParam(key: string, value: string | null, replace = false) {
    const next = new URLSearchParams(searchParams)
    if (value) next.set(key, value)
    else next.delete(key)
    if (['q', 'role', 'status'].includes(key)) next.delete('page')
    setSearchParams(next, { replace })
  }
}

function UserEmailChangeDialog({ selected, busy, error, form, onChange, onSubmit, onCancel }: {
  selected: AdminUser; busy: boolean; error: string | null; form: { email: string; reason: string }
  onChange: (form: { email: string; reason: string }) => void; onSubmit: (event: FormEvent) => void; onCancel: () => void
}) {
  const focus = useDialogFocus<HTMLFormElement>({ onDismiss: onCancel, busy })
  return <div className="admin-user-email-change-backdrop" onMouseDown={event => { if (event.currentTarget === event.target && !busy) onCancel() }} role="presentation">
    <form {...focus} aria-labelledby="admin-user-email-change-title" aria-modal="true" className="admin-user-email-change-dialog" data-screen="ADM-USR-V2-EMAIL-CHANGE" onSubmit={onSubmit} role="dialog">
      <h2 id="admin-user-email-change-title">이메일 ID를 변경할까요?</h2>
      <DefinitionRows rows={[["현재 ID", selected.email ?? selected.loginId], ['사용자', selected.name]]} />
      <p>이메일은 로그인 ID이므로 변경 후에는 새 주소로만 로그인할 수 있습니다.</p>
      <p>새 주소로 인증 메일이 발송되고, 인증 전까지 계정은 활성화 대기로 표시됩니다.</p>
      <label>새 이메일 주소 <b>*</b><input autoComplete="email" onChange={event => onChange({ ...form, email: event.target.value })} placeholder="user@example.invalid" required type="email" value={form.email} /></label>
      <small>변경 후 이 주소가 새 로그인 ID가 되고, 인증을 위한 새 초대 메일이 발송됩니다.</small>
      <label>변경 사유 <b>*</b><textarea onChange={event => onChange({ ...form, reason: event.target.value })} placeholder="예: 회사 이메일 도메인 변경" required rows={3} value={form.reason} /></label>
      {error && <div className="form-error" role="alert">{error}</div>}
      <div><button disabled={busy} onClick={onCancel} type="button">취소</button><button className="primary-button" disabled={busy || !form.email.trim() || !form.reason.trim()} type="submit">{busy ? '변경 중…' : '이메일 변경 및 인증 메일 발송'}</button></div>
    </form>
  </div>
}

function UserListState({ users, loading, error, filtered, onRetry, onClear, onCreate, children }: { users: AdminUser[]; loading: boolean; error: string | null; filtered: boolean; onRetry: () => void; onClear: () => void; onCreate: () => void; children: ReactNode }) {
  if (loading) return <div className="admin-user-skeleton" aria-label="사용자 목록 불러오는 중">{Array.from({ length: 6 }, (_, index) => <div key={index}><i /><i /><i /></div>)}</div>
  if (error) return <div className="admin-user-list-message"><strong>사용자 목록을 불러오지 못했습니다</strong><p>일시적인 오류일 수 있습니다. 잠시 후 다시 불러와 주세요.</p><button onClick={onRetry} type="button">다시 불러오기</button></div>
  if (users.length === 0 && filtered) return <div className="admin-user-list-message"><strong>검색 결과가 없습니다</strong><p>이름, 이메일, 전화번호, 매입처명을 확인하거나 필터를 초기화해 주세요.</p><button onClick={onClear} type="button">필터 초기화</button></div>
  if (users.length === 0) return <div className="admin-user-list-message"><strong>등록된 사용자가 없습니다</strong><p>첫 사용자를 등록하면 입력한 이메일로 초대 메일을 발송할 수 있습니다.</p><button className="primary-button" onClick={onCreate} type="button">사용자 등록 및 초대</button></div>
  return children
}

function UserDetailHeader({ selected, supplier, tab, tabs, onTab, onAction, onEdit }: { selected: AdminUser; supplier?: Supplier; tab: DetailTab; tabs: Array<{ value: DetailTab; label: string }>; onTab: (tab: DetailTab) => void; onAction: (action: UserAction) => void; onEdit: () => void }) {
  const primary = primaryAction(selected)
  const invokePrimary = () => primary.action === 'edit' ? onEdit() : onAction(primary.action)
  return (
    <header className="admin-user-detail-head">
      <div className="admin-user-detail-summary">
        <div className="admin-user-detail-title"><h1>{selected.name}</h1><AccountBadge status={selected.status} />{selected.roles.map((role) => <span className="role-badge" key={role}>{roleLabel(role)}</span>)}</div>
        <div className="admin-user-detail-meta"><span>{selected.email ?? selected.loginId}</span><span>{supplier ? `소속 매입처 ${supplier.name}` : '내부 사용자'}</span></div>
        <div className="admin-user-invitation-summary">{selected.invitation && <InvitationBadge status={selected.invitation.status} />}<span>{invitationSummary(selected)}</span></div>
      </div>
      <div className="admin-user-detail-actions"><button className="primary-button" disabled={selected.status === 'pending_activation' && selected.invitation?.status === 'sending'} onClick={invokePrimary} type="button">{primary.label}</button><details><summary>더 보기</summary><div>{selected.status === 'pending_activation' && <button className="danger-text" onClick={() => onAction('invite-cancel')} type="button">초대 취소</button>}{selected.status === 'active' && <button className="danger-text" onClick={() => onAction('deactivate')} type="button">사용 중지</button>}{selected.status === 'locked' && <button className="danger-text" onClick={() => onAction('deactivate')} type="button">사용 중지</button>}</div></details></div>
      <nav className="admin-user-tabs" aria-label="사용자 상세 탭" role="tablist">{tabs.map((item) => <button aria-selected={tab === item.value} className={tab === item.value ? 'active' : ''} key={item.value} onClick={() => onTab(item.value)} role="tab" type="button">{item.label}</button>)}</nav>
    </header>
  )
}

function AccountTab({ selected, supplier, editing, form, busy, error, onEdit, onEmailChange, onCancel, onChange, onSubmit }: { selected: AdminUser; supplier?: Supplier; editing: boolean; form: AccountForm; busy: boolean; error: string | null; onEdit: () => void; onEmailChange: () => void; onCancel: () => void; onChange: (form: AccountForm) => void; onSubmit: (event: FormEvent) => void }) {
  return (
    <section className="admin-user-two-column" data-screen="ADM-USR-V2-ACCOUNT">
      <article className="admin-user-card">
        <div className="admin-user-card-title"><h2>계정 정보</h2>{!editing && <button onClick={onEdit} type="button">이름·전화번호 수정</button>}</div>
        {editing ? <form className="admin-user-form" onSubmit={onSubmit}><label>이름 <span>*</span><input onChange={(event) => onChange({ ...form, name: event.target.value })} required value={form.name} /></label><label>전화번호<input onChange={(event) => onChange({ ...form, phone: event.target.value })} placeholder="010-0000-0000" value={form.phone} /></label><div className="admin-user-info-note">이메일 ID는 일반 정보와 분리된 이메일 변경 흐름에서만 바꿀 수 있습니다.</div><label>변경 사유 <span>*</span><textarea onChange={(event) => onChange({ ...form, reason: event.target.value })} required rows={2} value={form.reason} /></label>{error && <div className="form-error" role="alert">{error}</div>}<div className="admin-user-form-actions"><button onClick={onCancel} type="button">취소</button><button className="primary-button" disabled={busy || !form.reason.trim()} type="submit">{busy ? '저장 중…' : '저장'}</button></div></form> : <><DefinitionRows rows={accountRows(selected, supplier)} /><div className="admin-user-email-change-card"><strong>이메일 ID 변경</strong><p>이메일은 로그인 ID이므로 일반 정보 수정과 분리해 처리합니다. 변경하면 새 이메일 인증과 로그인 ID 변경이 함께 발생합니다.</p><button onClick={onEmailChange} type="button">이메일 주소 변경</button></div></>}
      </article>
      <div className="admin-user-card-stack"><article className="admin-user-card"><h2>계정 상태</h2><AccountBadge status={selected.status} /><p>{accountStatusDescription(selected)}</p></article><article className="admin-user-card"><h2>로그인 ID 정책</h2><ul><li>개인 이메일 주소를 로그인 ID로 사용하며 별도 ID를 만들지 않습니다.</li><li>이메일은 소문자로 정규화하고 Tenant 안에서 중복할 수 없습니다.</li><li>관리자는 비밀번호를 지정하거나 조회하지 않습니다.</li><li>비밀번호는 사용자가 초대 링크에서 직접 설정합니다.</li></ul></article></div>
    </section>
  )
}

function RolesTab({ selected, draftRoles, supplierId, supplierSearch, suppliers, onChange, onSupplierChange, onSupplierSearch, onReset, onSave, onCentralCountChange, onProductManagementChange }: { selected: AdminUser; draftRoles: Role[]; supplierId: string; supplierSearch: string; suppliers: Supplier[]; onChange: (roles: Role[]) => void; onSupplierChange: (id: string) => void; onSupplierSearch: (value: string) => void; onReset: () => void; onSave: () => void; onCentralCountChange: () => void; onProductManagementChange: () => void }) {
  const filteredSuppliers = suppliers.filter((supplier) => supplier.name.toLowerCase().includes(supplierSearch.trim().toLowerCase()))
  const unchanged = sameRoles(selected.roles, draftRoles) && (selected.supplierId ?? '') === supplierId
  return (
    <section className="admin-user-two-column" data-screen="ADM-USR-V2-ROLES">
      <article className="admin-user-card"><h2>역할 및 접근 권한</h2><p>관리자와 영업 담당자는 겸임할 수 있습니다. 매입처 담당자는 다른 역할과 겸임할 수 없습니다.</p><RoleSelector roles={draftRoles} onChange={onChange} />{draftRoles.includes('supplier') && <div className="admin-user-supplier-picker"><label>소속 매입처 <span>*</span><input onChange={(event) => onSupplierSearch(event.target.value)} placeholder="매입처명 검색" value={supplierSearch} /></label><div>{filteredSuppliers.map((supplier) => <button className={supplierId === supplier.id ? 'selected' : ''} key={supplier.id} onClick={() => onSupplierChange(supplier.id)} type="button"><strong>{supplier.name}</strong><span>{supplier.code}</span></button>)}</div><small>매입처는 이름으로 선택합니다. 내부 식별자를 직접 입력하지 않습니다.</small></div>}<div className="admin-user-form-actions"><button onClick={onReset} type="button">되돌리기</button><button className="primary-button" disabled={unchanged || draftRoles.length === 0 || (draftRoles.includes('supplier') && !supplierId)} onClick={onSave} type="button">역할 변경</button></div></article>
      <article className="admin-user-card"><h2>접근 범위 요약</h2><div className="admin-user-scope-lines">{draftRoles.map((role) => <div key={role}><strong>{roleLabel(role)}</strong><span>{roleScope(role)}</span></div>)}</div><div className="admin-user-capability-control"><div><strong>중앙 창고 재고 실사</strong><span>{selected.centralInventoryCountEnabled ? '중앙 창고의 초기 재고와 정기 실사를 진행할 수 있습니다.' : '중앙 창고 재고 실사를 사용할 수 없습니다.'}</span></div><button className="secondary-button" onClick={onCentralCountChange} type="button">{selected.centralInventoryCountEnabled ? '사용 중지' : '사용 허용'}</button></div><div className="admin-user-capability-control"><div><strong>제품관리</strong><span>{selected.productManagementEnabled ? '회사 공통 제품과 매입처 연결·매입단가를 관리할 수 있습니다.' : '제품 목록과 상세를 조회할 수 있습니다.'}</span><small>활성 영업 담당자에게 부여할 수 있습니다. 중앙 창고 실사 권한과 별개입니다.</small></div><button className="secondary-button" disabled={!selected.productManagementEnabled && (selected.status !== 'active' || !selected.roles.includes('sales_rep'))} onClick={onProductManagementChange} type="button">{selected.productManagementEnabled ? '제품관리 권한 회수' : '제품관리 권한 부여'}</button></div><div className="admin-user-warning-note">역할 또는 업무 권한을 변경하면 사유와 전후 값이 감사 이력에 기록됩니다.</div></article>
    </section>
  )
}

function BusinessTab({ user, editing, form, busy, error, onEdit, onCancel, onChange, onSubmit }: { user: AdminUser; editing: boolean; form: BusinessForm; busy: boolean; error: string | null; onEdit: () => void; onCancel: () => void; onChange: (form: BusinessForm) => void; onSubmit: (event: FormEvent) => void }) {
  const empty = !hasBusinessProfile(user)
  return (
    <section className="admin-user-two-column" data-screen="ADM-USR-V2-BUSINESS-PROFILE">
      <article className="admin-user-card"><h2>담당자 사업자정보</h2><div className="admin-user-blue-note">등록된 사업자정보는 Tenant 설정과 거래 유형에 따라 거래명세서의 공급자 또는 공급받는 자 정보로 사용될 수 있습니다. 표시 위치는 승인된 13A 거래명세서 규칙에 따라 시스템이 결정합니다.</div><div className="admin-user-info-note">사업자정보가 없어도 사용자 초대와 계정 활성화는 진행할 수 있습니다. 등록되지 않은 항목은 거래명세서에서 공란으로 표시됩니다. 모든 항목은 선택 입력이며 수정은 관리자만 가능합니다.</div>{!editing && empty && <div className="admin-user-empty-card"><strong>등록된 사업자정보가 없습니다</strong><p>사업자정보가 없어도 초대와 계정 활성화는 진행됩니다.</p><button className="primary-button" onClick={onEdit} type="button">사업자정보 등록</button></div>}{!editing && !empty && <><DefinitionRows rows={businessRows(user)} /><div className="admin-user-form-actions"><button onClick={onEdit} type="button">사업자정보 수정</button></div></>}{editing && <BusinessFormFields busy={busy} error={error} form={form} onCancel={onCancel} onChange={onChange} onSubmit={onSubmit} />}</article>
      <article className="admin-user-card"><h2>거래명세서 사용 범위</h2><ul><li>거래명세서 상단 사업자 표시 정보에만 사용됩니다.</li><li>회사명, 사업자등록번호, 업태, 종목, 대표자명, 주소</li><li>매입, 매출, 미수금, 정산 계산에는 영향을 주지 않습니다.</li></ul><div className="admin-user-info-note">Tenant의 공급자 판단 설정과 거래 유형별 선택은 Tenant 설정과 Backend 생성 로직이 담당합니다. 사용자 관리에서는 편집하지 않습니다.</div><div className="admin-user-info-note">사업자정보 변경은 변경 사유와 함께 감사 이력에 기록됩니다.</div></article>
    </section>
  )
}

function SecurityTab({ user, users, onAction, onPreview }: { user: AdminUser; users: AdminUser[]; onAction: (action: UserAction) => void; onPreview: () => void }) {
  const state = securityState(user, users)
  return (
    <section className="admin-user-two-column" data-screen={securityScreen(user)}>
      <article className="admin-user-card"><h2>{state.title}</h2><p>{state.description}</p><DefinitionRows rows={state.rows} />{state.warning && <div className="admin-user-warning-note">{state.warning}</div>}<div className="admin-user-security-actions">{state.actions.map((action) => <button className={action.primary ? 'primary-button' : action.danger ? 'danger-button' : ''} key={action.label} onClick={() => onAction(action.action)} type="button">{action.label}</button>)}</div></article>
      <div className="admin-user-card-stack"><article className="admin-user-card"><h2>비밀번호 처리 방식</h2><ul><li>관리자는 임시 비밀번호를 입력하거나 생성하지 않습니다.</li><li>사용자의 현재 비밀번호는 조회할 수 없습니다.</li><li>재설정은 별도의 승인된 본인 확인 흐름에서 제공합니다.</li><li>초대 링크 원문과 인증 token은 화면에 표시하지 않습니다.</li></ul></article><article className="admin-user-card"><h2>초대 링크 정책</h2><ul><li>초대 링크는 일회용이며 유효시간은 48시간입니다.</li><li>재발송하면 기존 링크는 즉시 무효화됩니다.</li><li>비밀번호 설정 후에는 같은 링크를 다시 쓸 수 없습니다.</li><li>설정 완료 후 자동 로그인 없이 로그인 화면으로 이동합니다.</li></ul><button onClick={onPreview} type="button">초대 이메일 미리보기</button></article></div>
    </section>
  )
}

function AuditTab({ userId }: { userId: string }) {
  return <section className="admin-user-card admin-user-audit" data-screen="ADM-USR-V2-AUDIT"><h2>변경 이력</h2><AuditHistoryPanel endpoint={`/api/v1/admin/users/${encodeURIComponent(userId)}/audit-events`} pageSizeParam="page_size" description="선택한 사용자와 연결된 초대의 주요 변경 내역을 확인합니다. 현재 권한으로 공개된 요약과 변경 항목만 표시합니다." /></section>
}

function UserCreatePage({ form, suppliers, businessOpen, busy, error, onChange, onBusinessToggle, onSubmit, onPreview, onBack }: { form: CreateForm; suppliers: Supplier[]; businessOpen: boolean; busy: boolean; error: string | null; onChange: (form: CreateForm) => void; onBusinessToggle: () => void; onSubmit: (event: FormEvent<HTMLFormElement>) => void; onPreview: () => void; onBack: () => void }) {
  const valid = form.name.trim() && form.email.trim() && form.roles.length > 0 && form.reason.trim() && (!form.roles.includes('supplier') || form.supplierId)
  return (
    <main className="admin-user-create-page" data-screen="ADM-USR-V2-CREATE-INVITE"><form onSubmit={onSubmit}><div className="admin-user-create-content"><button className="admin-user-back" onClick={onBack} type="button">← 사용자 목록</button><h1>사용자 등록 및 초대</h1><p>입력한 이메일 주소가 로그인 ID가 되고, 저장 시 48시간 동안 유효한 일회용 초대 메일이 발송됩니다. 관리자는 비밀번호를 입력하지 않습니다.</p><div className="admin-user-create-sections">
      <section className="admin-user-card"><SectionTitle letter="A" title="계정 정보" /><div className="admin-user-field-grid"><label><span className="admin-user-field-label">이름 <b>*</b></span><input onChange={(event) => onChange({ ...form, name: event.target.value })} placeholder="예: 김영업" required value={form.name} /></label><label>전화번호<input onChange={(event) => onChange({ ...form, phone: event.target.value })} placeholder="010-0000-0000" value={form.phone} /></label><label className="wide"><span className="admin-user-field-label">이메일 주소 <b>*</b></span><input autoComplete="email" onChange={(event) => onChange({ ...form, email: event.target.value })} placeholder="user@example.invalid" required type="email" value={form.email} /></label></div><div className="admin-user-field-help">입력한 이메일 주소가 로그인 ID가 되며 계정 초대 메일이 발송됩니다. 소문자로 정규화되어 저장됩니다.</div></section>
      <section className="admin-user-card"><SectionTitle letter="B" title="역할" /><p>관리자와 영업 담당자는 겸임할 수 있습니다. 매입처 담당자는 단독 역할입니다.</p><RoleSelector roles={form.roles} onChange={(roles) => onChange({ ...form, roles, supplierId: roles.includes('supplier') ? form.supplierId : '' })} />{form.roles.includes('supplier') && <label className="admin-user-create-supplier">소속 매입처 <span>*</span><select onChange={(event) => onChange({ ...form, supplierId: event.target.value })} required value={form.supplierId}><option value="">매입처 선택</option>{suppliers.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name} ({supplier.code})</option>)}</select></label>}</section>
      {form.roles.includes('sales_rep') && <section className="admin-user-card"><SectionTitle letter="C" optional title="담당자 사업자정보" /><p>거래명세서에 사용되는 정보입니다. 지금 비워 두고 나중에 사업자정보 탭에서 등록할 수 있으며, 초대와 활성화를 차단하지 않습니다.</p>{!businessOpen && <button onClick={onBusinessToggle} type="button">사업자정보 지금 입력</button>}{businessOpen && <><BusinessFields form={form} onChange={onChange} /><div className="admin-user-form-actions"><button onClick={onBusinessToggle} type="button">사업자정보 접기</button></div></>}</section>}
      <section className="admin-user-card"><SectionTitle letter="D" title="등록 및 감사" /><div className="admin-user-create-audit"><label>등록 사유 <span>*</span><textarea onChange={(event) => onChange({ ...form, reason: event.target.value })} placeholder="예: 신규 영업담당자 입사, 매입처 담당자 교체" required rows={3} value={form.reason} /></label><div className="admin-user-email-summary"><strong>초대 이메일 요약</strong><DefinitionRows rows={[["수신", form.email || '이메일 주소 입력 시 표시'], ['제목', '팜노트 계정이 생성되었습니다'], ['CTA', '팜노트 계정 시작하기'], ['유효시간', '발송 후 48시간 · 일회용']]} /><button onClick={onPreview} type="button">전체 미리보기</button></div></div></section>
    </div>{error && <div className="form-error" role="alert">{error}</div>}</div><div className="admin-user-create-actions"><span>저장 시 48시간 유효한 일회용 초대 메일이 발송됩니다. 임시 비밀번호는 사용하지 않습니다.</span><button onClick={onBack} type="button">취소</button><button disabled={busy || !valid} name="sendInvitation" type="submit" value="create-only">사용자 등록만</button><button className="primary-button" disabled={busy || !valid} name="sendInvitation" type="submit" value="create-invite">{busy ? '등록 중…' : '사용자 등록 및 초대 이메일 보내기'}</button></div></form></main>
  )
}

function InvitationEmailPreviewPage({ name, email, onBack }: { name: string; email: string; onBack: () => void }) {
  return <main className="admin-user-email-page" data-screen="ADM-USR-V2-EMAIL-PREVIEW"><button className="admin-user-back" onClick={onBack} type="button">← 사용자 목록</button><h1>초대 이메일 미리보기</h1><p>비밀번호와 인증 token 원문은 본문에 표시하지 않습니다. CTA는 계정 활성화 화면으로 이동합니다.</p><div className="admin-user-email-layout"><div className="admin-user-email-canvas"><article><header><img alt="PharmNote" src="/pharmnote-lockup.svg" /></header><div><h2>팜노트 계정이 생성되었습니다</h2><p>{name || '사용자'}님, PharmNote 계정이 생성되었습니다. 아래 버튼에서 본인 비밀번호를 설정하면 계정 사용을 시작할 수 있습니다.</p><DefinitionRows rows={[["소속", '(주) 본사 생활건강 · 본사'], ['이름', name || '사용자'], ['로그인 ID', email || '이메일을 입력하세요']]} /><span className="admin-user-email-cta">팜노트 계정 시작하기</span><p>이 링크는 발송 시각으로부터 <strong>48시간</strong> 동안만 사용할 수 있습니다.<br />링크는 한 번만 사용할 수 있으며, 비밀번호 설정 후에는 다시 열리지 않습니다.<br />본인이 요청하지 않은 메일이라면 관리자에게 문의해 주세요.</p></div><footer>이 메일은 팜노트 관리자가 계정을 생성할 때 자동 발송됩니다. 비밀번호는 메일 본문에 포함되지 않습니다.</footer></article></div><div className="admin-user-card-stack"><article className="admin-user-card"><h2>계정 활성화 연결</h2><ol><li>초대 이메일 수신</li><li>일회용 링크에서 토큰 검증</li><li>본인 비밀번호 설정</li><li>로그인 화면에서 이메일로 로그인</li></ol><div className="admin-user-info-note">계정 활성화와 비밀번호 설정 UI는 Pharmnote Login 디자인의 승인된 흐름을 사용합니다.</div></article><article className="admin-user-card"><h2>활성화 화면 비밀번호 규칙</h2><ul><li>최소 8자, 최대 100자</li><li>영문 대문자·소문자·숫자·특수문자 각 1자 이상</li><li>비밀번호와 비밀번호 확인 2회 입력</li><li>흔한 비밀번호와 이메일 포함 비밀번호는 사용 불가</li><li>보기·숨기기, 붙여넣기와 비밀번호 관리자 허용</li></ul></article></div></div></main>
}

function RoleSelector({ roles, onChange }: { roles: Role[]; onChange: (roles: Role[]) => void }) {
  const toggle = (role: Role) => { if (role === 'supplier') return onChange(roles.includes(role) ? [] : ['supplier']); const withoutSupplier = roles.filter((value) => value !== 'supplier'); onChange(withoutSupplier.includes(role) ? withoutSupplier.filter((value) => value !== role) : [...withoutSupplier, role]) }
  return <div className="admin-user-role-selector">{availableRoles.map((role) => <label className={roles.includes(role.value) ? 'selected' : ''} key={role.value}><input checked={roles.includes(role.value)} onChange={() => toggle(role.value)} type="checkbox" /><span><strong>{role.label}</strong><small>{role.description}</small>{role.value !== 'supplier' && roles.includes('supplier') && <em>매입처 담당자와 겸임할 수 없습니다. 선택하면 매입처 역할이 해제됩니다.</em>}{role.value === 'supplier' && roles.length > 0 && !roles.includes('supplier') && <em>선택하면 관리자·영업 담당자 역할이 해제됩니다.</em>}</span></label>)}</div>
}

function BusinessFormFields({ form, busy, error, onChange, onCancel, onSubmit }: { form: BusinessForm; busy: boolean; error: string | null; onChange: (form: BusinessForm) => void; onCancel: () => void; onSubmit: (event: FormEvent) => void }) {
  return <form className="admin-user-form" onSubmit={onSubmit}><BusinessFields form={form} onChange={onChange} /><label>변경 사유 <span>*</span><textarea onChange={(event) => onChange({ ...form, reason: event.target.value })} required rows={2} value={form.reason} /></label>{error && <div className="form-error" role="alert">{error}</div>}<div className="admin-user-form-actions"><button onClick={onCancel} type="button">취소</button><button className="primary-button" disabled={busy || !form.reason.trim()} type="submit">{busy ? '저장 중…' : '사업자정보 저장'}</button></div></form>
}

function BusinessFields<T extends BusinessFieldsData>({ form, onChange }: { form: T; onChange: (form: T) => void }) {
  return <div className="admin-user-business-fields"><label>회사명<input onChange={(event) => onChange({ ...form, businessName: event.target.value })} value={form.businessName} /></label><label>사업자등록번호<input inputMode="numeric" maxLength={10} onChange={(event) => onChange({ ...form, registrationNo: event.target.value })} placeholder="숫자 10자리" value={form.registrationNo} /></label><label>업태<input onChange={(event) => onChange({ ...form, businessType: event.target.value })} value={form.businessType} /></label><label>종목<input onChange={(event) => onChange({ ...form, businessItem: event.target.value })} value={form.businessItem} /></label><label>대표자명<input onChange={(event) => onChange({ ...form, representativeName: event.target.value })} value={form.representativeName} /></label><label>우편번호<input onChange={(event) => onChange({ ...form, postalCode: event.target.value })} value={form.postalCode} /></label><label className="wide">기본주소<input onChange={(event) => onChange({ ...form, address1: event.target.value })} value={form.address1} /></label><label className="wide">상세주소<input onChange={(event) => onChange({ ...form, address2: event.target.value })} value={form.address2} /></label></div>
}

function DefinitionRows({ rows }: { rows: Array<[string, string]> }) { return <dl className="admin-user-definition-rows">{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl> }
function SectionTitle({ letter, title, optional = false }: { letter: string; title: string; optional?: boolean }) { return <div className="admin-user-section-title"><span>{letter}</span><h2>{title}</h2>{optional && <em>선택 입력</em>}</div> }
function AccountBadge({ status }: { status: AdminUser['status'] }) { return <span className={`account-badge ${status}`}>{accountStatusLabel(status)}</span> }
function InvitationBadge({ status }: { status: string }) { return <span className={`invitation-badge ${status}`}>{invitationLabel(status)}</span> }
function invitationWarningBadge(user: AdminUser) { const status = user.invitation?.status; return status && ['not_sent', 'failed', 'expired'].includes(status) ? <InvitationBadge status={status} /> : null }

interface AccountForm { name: string; phone: string; reason: string }
interface BusinessFieldsData { businessName: string; registrationNo: string; businessType: string; businessItem: string; representativeName: string; postalCode: string; address1: string; address2: string }
interface BusinessForm extends BusinessFieldsData { reason: string }
interface CreateForm extends BusinessFieldsData { name: string; phone: string; email: string; supplierId: string; roles: Role[]; reason: string }

const emptyAccountForm: AccountForm = { name: '', phone: '', reason: '' }
const emptyBusinessForm: BusinessForm = { businessName: '', registrationNo: '', businessType: '', businessItem: '', representativeName: '', postalCode: '', address1: '', address2: '', reason: '' }
const emptyCreateForm: CreateForm = { ...emptyBusinessForm, name: '', phone: '', email: '', supplierId: '', roles: [] }

function toBusinessForm(user: AdminUser): BusinessForm { return { businessName: user.businessName ?? '', registrationNo: user.registrationNo ?? '', businessType: user.businessType ?? '', businessItem: user.businessItem ?? '', representativeName: user.representativeName ?? '', postalCode: user.postalCode ?? '', address1: user.address1 ?? '', address2: user.address2 ?? '', reason: '' } }
function hasBusinessProfile(user: AdminUser) { return Boolean(user.businessName || user.registrationNo || user.businessType || user.businessItem || user.representativeName || user.postalCode || user.address1 || user.address2) }
function accountRows(user: AdminUser, supplier?: Supplier): Array<[string, string]> { return [['이름', user.name], ['이메일 ID', user.email ?? user.loginId], ['전화번호', user.phone ?? '미등록'], ['계정 상태', accountStatusLabel(user.status)], ['소속 매입처', supplier?.name ?? '해당 없음'], ['최근 로그인', user.lastLoginAt ? formatDate(user.lastLoginAt) : '로그인 이력 없음'], ['로그인 실패 횟수', `${user.failedLoginCount}회`], ['사용자 등록일', formatDate(user.createdAt)], ['초대 발송일', user.invitation?.sentAt ? formatDate(user.invitation.sentAt) : '미발송'], ['초대 만료일', user.invitation?.expiresAt ? formatDate(user.invitation.expiresAt) : '해당 없음'], ['활성화 완료일', user.invitation?.usedAt ? formatDate(user.invitation.usedAt) : '미완료']] }
function businessRows(user: AdminUser): Array<[string, string]> { return [['회사명', user.businessName ?? '미등록'], ['사업자등록번호', user.registrationNo ?? '미등록'], ['업태', user.businessType ?? '미등록'], ['종목', user.businessItem ?? '미등록'], ['대표자명', user.representativeName ?? '미등록'], ['우편번호', user.postalCode ?? '미등록'], ['기본주소', user.address1 ?? '미등록'], ['상세주소', user.address2 ?? '미등록']] }
function nullable(value: string) { return value.trim() || null }
function roleLabel(role: Role) { return role === 'admin' ? '관리자' : role === 'sales_rep' ? '영업 담당자' : '매입처 담당자' }
function roleScope(role: Role) { return role === 'admin' ? 'Tenant 기준 정보와 사용자·권한을 관리합니다.' : role === 'sales_rep' ? '담당 약국과 현장 영업 업무에 접근합니다.' : '연결된 매입처의 공급사 화면에만 접근합니다.' }
function accountStatusLabel(status: AdminUser['status']) { return status === 'pending_activation' ? '활성화 대기' : status === 'active' ? '사용 중' : status === 'locked' ? '잠김' : '사용 중지' }
function invitationFailureDescription(user: AdminUser) {
  return [
    'ses_accessdeniedexception',
    'delivery_configuration_missing',
    'smtp_configuration_invalid',
    'smtp_authentication_failed',
    'smtp_tls_failed',
  ].includes(user.invitation?.deliveryErrorCode ?? '')
    ? '초대 메일 발송 설정을 확인해야 합니다. 운영 관리자에게 문의해 주세요. 계정은 활성화 대기로 유지됩니다.'
    : '초대 메일 발송에 실패했습니다. 계정은 활성화 대기로 유지되며 초대를 다시 보낼 수 있습니다.'
}
function accountStatusDescription(user: AdminUser) {
  if (user.status === 'active') return '이메일 로그인과 부여된 역할의 업무를 사용할 수 있습니다.'
  if (user.status === 'locked') return '로그인 실패가 반복되어 로그인이 차단되었습니다.'
  if (user.status === 'inactive') return '로그인이 차단되었지만 데이터와 변경 이력은 보존됩니다.'
  switch (user.invitation?.status) {
    case 'failed': return invitationFailureDescription(user)
    case 'sending': return '초대 메일을 발송하고 있습니다. 발송 결과를 확인한 뒤 다시 시도해 주세요.'
    case 'sent': return '초대 메일을 발송했고 사용자가 아직 비밀번호를 설정하지 않았습니다. 링크는 발송 후 48시간 동안 한 번만 사용할 수 있습니다.'
    case 'expired': return '초대 링크가 만료되어 새 초대 메일을 발송해야 합니다.'
    case 'revoked': return '초대가 취소되어 기존 링크로 계정을 활성화할 수 없습니다.'
    case 'used': return '초대 링크가 사용되었습니다. 계정 상태를 새로 확인해 주세요.'
    default: return '사용자는 등록되었지만 초대 메일이 아직 발송되지 않았습니다.'
  }
}
function invitationLabel(status: string) { const labels: Record<string, string> = { not_sent: '초대 미발송', sending: '초대 발송 중', sent: '초대 발송 완료', failed: '초대 발송 실패', expired: '초대 만료', revoked: '초대 취소', used: '활성화 완료' }; return labels[status] ?? status }
function invitationSummary(user: AdminUser) { const invitation = user.invitation; if (!invitation) return '초대 이력 없음'; if (user.status !== 'pending_activation') return invitation.usedAt ? `활성화 완료 ${formatDate(invitation.usedAt)}` : '초대 이력 없음'; if (invitation.status === 'sending') return '초대 발송 처리 중'; if (invitation.status === 'revoked') return '초대 취소 · 기존 링크 사용 불가'; if (invitation.status === 'used') return '초대 링크 사용 완료 · 계정 상태 확인 필요'; if (invitation.status === 'not_sent') return '초대 미발송 · 초대 발송일 미발송 · 초대 만료일 해당 없음'; if (invitation.status === 'failed') return '초대 발송 실패 · 계정 상태는 활성화 대기 유지'; if (invitation.status === 'expired') return `초대 만료 · ${invitation.expiresAt ? formatDate(invitation.expiresAt) : ''}`; return `초대 발송 ${invitation.sentAt ? formatDate(invitation.sentAt) : '처리 중'} · ${invitation.expiresAt ? `${formatDate(invitation.expiresAt)} 만료` : '만료 시각 계산 중'}` }
function primaryAction(user: AdminUser): { label: string; action: UserAction | 'edit' } { if (user.status === 'active') return { label: '이름·전화번호 수정', action: 'edit' }; if (user.status === 'locked') return { label: '잠금 해제', action: 'unlock' }; if (user.status === 'inactive') return { label: '사용 재개', action: 'activate' }; if (user.invitation?.status === 'not_sent') return { label: '초대 이메일 보내기', action: 'invite-send' }; if (user.invitation?.status === 'failed') return { label: '초대 이메일 재발송', action: 'invite-resend' }; if (user.invitation?.status === 'expired') return { label: '새 초대 이메일 보내기', action: 'invite-resend' }; return { label: '초대 이메일 재발송', action: 'invite-resend' } }
function securityScreen(user: AdminUser) { if (user.status === 'active') return 'ADM-USR-V2-SECURITY-ACTIVE'; if (user.status === 'locked') return 'ADM-USR-V2-SECURITY-LOCKED'; if (user.status === 'inactive') return 'ADM-USR-V2-SECURITY-INACTIVE'; if (user.invitation?.status === 'not_sent') return 'ADM-USR-V2-SECURITY-NOT-SENT'; if (user.invitation?.status === 'failed') return 'ADM-USR-V2-INVITE-FIRST-FAILED'; if (user.invitation?.status === 'expired') return 'ADM-USR-V2-SECURITY-EXPIRED'; return 'ADM-USR-V2-SECURITY-PENDING' }
function securityState(user: AdminUser, users: AdminUser[]) { const invitation = user.invitation; const actor = invitation ? users.find((item) => item.id === invitation.requestedByUserId)?.name ?? '관리자' : '관리자'; if (user.status === 'pending_activation' && (!invitation || invitation.status === 'not_sent')) return { title: '사용자 등록 완료 · 초대 미발송', description: '사용자 계정은 등록되었지만 초대 이메일은 아직 발송되지 않았습니다. 발송하면 48시간 동안 유효한 일회용 계정 활성화 링크가 생성됩니다.', rows: [['등록 이메일', user.email ?? user.loginId], ['사용자 등록일', formatDate(user.createdAt)], ['등록 관리자', actor], ['초대 발송일', '미발송'], ['초대 만료일', '해당 없음']] as Array<[string, string]>, warning: null, actions: [{ label: '초대 이메일 보내기', action: 'invite-send' as UserAction, primary: true }, { label: '등록 취소', action: 'invite-cancel' as UserAction, danger: true }] }; if (user.status === 'pending_activation' && invitation?.status === 'failed') return { title: '최초 초대 발송 실패', description: invitationFailureDescription(user), rows: [['등록 이메일', user.email ?? user.loginId], ['사용자 등록일', formatDate(user.createdAt)], ['등록 관리자', actor], ['초대 발송일', '미발송 (발송 실패)'], ['초대 만료일', '해당 없음']] as Array<[string, string]>, warning: '계정 상태는 활성화 대기, 초대 상태는 발송 실패입니다. 신규 등록 대신 재발송으로 처리해 주세요.', actions: [{ label: '초대 이메일 재발송', action: 'invite-resend' as UserAction, primary: true }, { label: '등록 취소', action: 'invite-cancel' as UserAction, danger: true }] }; if (user.status === 'pending_activation' && invitation?.status === 'expired') return { title: '초대 만료', description: '초대 유효시간 48시간이 지나 링크를 사용할 수 없습니다. 새 초대 메일을 발송해야 계정을 활성화할 수 있습니다.', rows: [['초대 발송 이메일', user.email ?? user.loginId], ['초대 발송일', invitation.sentAt ? formatDate(invitation.sentAt) : '미발송'], ['만료 일시', invitation.expiresAt ? formatDate(invitation.expiresAt) : '해당 없음'], ['마지막 발송자', actor]] as Array<[string, string]>, warning: '기존 초대 링크는 더 이상 사용할 수 없습니다. 새 초대를 발송하면 48시간 유효한 새 일회용 링크가 만들어집니다.', actions: [{ label: '새 초대 이메일 보내기', action: 'invite-resend' as UserAction, primary: true }, { label: '초대 취소', action: 'invite-cancel' as UserAction, danger: true }] }; if (user.status === 'pending_activation' && invitation?.status !== 'sent') return { title: invitation?.status === 'sending' ? '초대 발송 처리 중' : invitation?.status === 'revoked' ? '초대 취소' : '초대 링크 사용 완료', description: accountStatusDescription(user), rows: [['등록 이메일', user.email ?? user.loginId], ['최근 변경일', formatDate(user.updatedAt)]] as Array<[string, string]>, warning: null, actions: invitation?.status === 'revoked' ? [{ label: '새 초대 이메일 보내기', action: 'invite-resend' as UserAction, primary: true }] : [] }; if (user.status === 'pending_activation') return { title: '초대 발송 완료 · 활성화 대기', description: '사용자가 초대 메일에서 비밀번호를 설정하면 사용 중 상태로 전환됩니다.', rows: [['초대 발송 이메일', user.email ?? user.loginId], ['초대 발송일', invitation?.sentAt ? formatDate(invitation.sentAt) : '처리 중'], ['초대 만료일', invitation?.expiresAt ? formatDate(invitation.expiresAt) : '계산 중'], ['마지막 발송자', actor]] as Array<[string, string]>, warning: null, actions: [{ label: '초대 이메일 재발송', action: 'invite-resend' as UserAction, primary: true }, { label: '초대 취소', action: 'invite-cancel' as UserAction, danger: true }] }; if (user.status === 'locked') return { title: '계정 잠김', description: '로그인 실패가 반복되어 로그인이 차단된 상태입니다.', rows: [['로그인 실패 횟수', `${user.failedLoginCount}회`], ['해제 예정', user.lockedUntil ? formatDate(user.lockedUntil) : '관리자 해제 필요'], ['최근 로그인', user.lastLoginAt ? formatDate(user.lastLoginAt) : '이력 없음']] as Array<[string, string]>, warning: '잠금을 해제하면 실패 횟수가 초기화됩니다.', actions: [{ label: '잠금 해제', action: 'unlock' as UserAction, primary: true }, { label: '사용 중지', action: 'deactivate' as UserAction, danger: true }] }; if (user.status === 'inactive') return { title: '사용 중지', description: '로그인이 차단된 계정입니다. 데이터와 과거 이력은 보존됩니다.', rows: [['사용 중지 일시', formatDate(user.updatedAt)], ['로그인 ID', user.email ?? user.loginId]] as Array<[string, string]>, warning: null, actions: [{ label: '사용 재개', action: 'activate' as UserAction, primary: true }] }; return { title: '사용 중 계정 보안', description: '관리자는 비밀번호를 조회하거나 지정하지 않습니다.', rows: [['로그인 ID', user.email ?? user.loginId], ['최근 로그인', user.lastLoginAt ? formatDate(user.lastLoginAt) : '이력 없음'], ['로그인 실패 횟수', `${user.failedLoginCount}회`], ['활성화 완료', invitation?.usedAt ? formatDate(invitation.usedAt) : '—']] as Array<[string, string]>, warning: null, actions: [{ label: '사용 중지', action: 'deactivate' as UserAction, danger: true }] } }
function sameRoles(left: Role[], right: Role[]) { return [...left].sort().join(',') === [...right].sort().join(',') }
function actionLabel(action: UserAction | null) { const labels: Record<UserAction, string> = { roles: '역할 변경', 'central-count': '중앙 실사 권한 변경', 'product-management': '제품관리 권한 변경', activate: '사용 재개', deactivate: '사용 중지', unlock: '잠금 해제', 'invite-send': '초대 발송', 'invite-resend': '초대 재발송', 'invite-cancel': '초대 취소' }; return action ? labels[action] : '변경' }
function actionDescription(action: UserAction | null, user?: AdminUser) { if (action === 'roles') return '변경 즉시 새 권한이 적용되고 기존 세션이 폐기됩니다.'; if (action === 'product-management') return '회사 공통 제품과 매입처 연결·매입단가 관리에 적용됩니다. 회수하면 열린 화면에서도 새로운 변경을 저장할 수 없습니다. 영업 담당자 역할을 해제하면 이 권한도 회수됩니다.'; if (action === 'central-count') return '이 설정은 중앙 창고 재고 실사에만 적용되며 매입처 검색 설정과는 별개입니다.'; if (action === 'invite-send') return '48시간 동안 한 번만 사용할 수 있는 활성화 링크를 보냅니다.'; if (action === 'invite-resend') return '기존 활성화 링크를 즉시 폐기하고 새 링크를 보냅니다.'; if (action === 'invite-cancel') return '현재 활성화 링크를 폐기합니다. 사용자는 등록 상태로 유지됩니다.'; if (action === 'deactivate') return '사용자는 즉시 로그인할 수 없게 됩니다.'; if (action === 'unlock') return '로그인 실패 횟수와 잠금 시간이 초기화됩니다.'; return `${user?.name ?? '사용자'} 계정을 다시 사용할 수 있게 합니다.` }
function errorMessage(caught: unknown, fallback: string) {
  if (caught instanceof ApiTransportError) {
    return 'API 서버에 연결할 수 없습니다. 네트워크 상태를 확인해 주세요. 연결이 정상이라면 관리자에게 웹과 API의 접근 허용 설정을 확인해 달라고 요청해 주세요.'
  }
  if (!(caught instanceof ApiError)) return fallback
  const message = caught.isConflict ? `${caught.message} 최신 정보를 불러온 뒤 다시 확인해 주세요.` : caught.message
  return caught.correlationId ? `${message} 문의 코드 ${caught.correlationId}` : message
}
function userAction(value: string | null): UserAction | null { return value === 'roles' || value === 'central-count' || value === 'product-management' || value === 'activate' || value === 'deactivate' || value === 'unlock' || value === 'invite-send' || value === 'invite-resend' || value === 'invite-cancel' ? value : null }
function userTab(value: string | null): DetailTab { return value === 'roles' || value === 'business' || value === 'security' || value === 'audit' ? value : 'account' }
function preservedListParams(params: URLSearchParams) { const next = new URLSearchParams(); for (const key of ['q', 'role', 'status', 'page']) { const value = params.get(key); if (value) next.set(key, value) } return next.toString() }

function userListPage(value: string | null) {
  if (!value || !/^\d+$/.test(value)) return 0
  const page = Number(value)
  return Number.isSafeInteger(page) && page <= 2147483647 ? page : 0
}
