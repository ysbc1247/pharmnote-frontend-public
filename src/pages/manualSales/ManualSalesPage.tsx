import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import type { ManualSalesTransactionDto } from '../../api/generated'
import type { Account, Product, AdminUser } from '../../api/types'
import { useApiPagedQuery } from '../../api/useApiPagedQuery'
import { useApiQuery } from '../../api/useApiQuery'
import { useAuth } from '../../auth/authContextState'
import { PageHeader } from '../../shared/PageHeader'
import { QueryState } from '../../shared/QueryState'
import { StatusBadge } from '../../shared/StatusBadge'
import { formatDate } from '../../shared/format'
import { ManualSalesEditor } from './ManualSalesEditor'
import { typeLabel, formatManualMoney } from './manualSalesLabels'

export function ManualSalesPage() {
  const { hasRole, session } = useAuth()
  if (!hasRole('admin'))
    return (
      <main className="page">
        <PageHeader
          eyebrow="관리자 거래 등록"
          title="수동 판매 등록"
          description="관리자만 수동 거래를 등록할 수 있습니다."
        />
        <QueryState
          loading={false}
          error="이 작업을 수행할 권한이 없습니다."
          variant="permission"
        />
      </main>
    )
  return (
    <ManualSalesWorkspace key={`${session?.tenant.id}:${session?.user.id}`} />
  )
}

function ManualSalesWorkspace() {
  const [params, setParams] = useSearchParams()
  const selectedId = params.get('draft')
  const status = ['draft', 'posted', 'reversed'].includes(
    params.get('status') ?? '',
  )
    ? params.get('status')!
    : ''
  const accountsQuery = useApiPagedQuery<Account>('/api/v1/accounts?size=100')
  const usersQuery = useApiPagedQuery<AdminUser>('/api/v1/admin/users?size=100')
  const productsQuery = useApiPagedQuery<Product>('/api/v1/products?size=100')
  const history = useApiPagedQuery<ManualSalesTransactionDto>(
    `/api/v1/admin/manual-sales-transactions${status ? `?status=${status}` : ''}`,
  )
  const detail = useApiQuery<ManualSalesTransactionDto>(
    selectedId && selectedId !== 'new'
      ? `/api/v1/admin/manual-sales-transactions/${encodeURIComponent(selectedId)}`
      : null,
  )
  const [page, setPage] = useState(0)
  const accounts = accountsQuery.data ?? []
  const users = usersQuery.data ?? []
  const rows = history.data ?? []
  const visiblePage = Math.min(
    page,
    Math.max(0, Math.ceil(rows.length / 25) - 1),
  )
  const changeSelection = (id: string | null) => {
    const next = new URLSearchParams(params)
    if (id) next.set('draft', id)
    else next.delete('draft')
    setParams(next)
  }
  const loading =
    accountsQuery.loading ||
    usersQuery.loading ||
    productsQuery.loading ||
    (selectedId ? detail.loading : history.loading)
  const queryError =
    accountsQuery.error ??
    usersQuery.error ??
    productsQuery.error ??
    (selectedId ? detail.error : history.error)
  return (
    <main className="page manual-sales-page">
      <PageHeader
        eyebrow="관리자 거래 등록"
        title="수동 판매 등록"
        description="누락되거나 정정이 필요한 거래를 초안으로 검토한 뒤 확정합니다."
        actions={
          <Link className="secondary-button" to="/transactions">
            판매·수금 내역
          </Link>
        }
      />
      <QueryState
        loading={loading}
        error={queryError}
        correlationId={detail.correlationId ?? history.correlationId}
        onRetry={() =>
          void Promise.all([
            accountsQuery.reload(),
            usersQuery.reload(),
            productsQuery.reload(),
            detail.reload(),
            history.reload(),
          ])
        }
      />
      {!loading &&
        !queryError &&
        (selectedId ? (
          <ManualSalesEditor
            key={`${selectedId}:${detail.data?.version ?? 'new'}`}
            initial={selectedId === 'new' ? null : (detail.data ?? null)}
            accounts={accounts}
            users={users}
            products={productsQuery.data ?? []}
            onClose={() => changeSelection(null)}
            onSaved={async (saved) => {
              await history.reload()
              if (saved.id !== selectedId && saved.id) changeSelection(saved.id)
              else await detail.reload()
            }}
          />
        ) : (
          <>
            <div className="manual-sales-toolbar">
              <label>
                거래 상태
                <select
                  aria-label="수동 거래 상태"
                  value={status}
                  onChange={(event) => {
                    const next = new URLSearchParams(params)
                    if (event.target.value)
                      next.set('status', event.target.value)
                    else next.delete('status')
                    setParams(next)
                    setPage(0)
                  }}
                >
                  <option value="">전체 상태</option>
                  <option value="draft">초안</option>
                  <option value="posted">확정</option>
                  <option value="reversed">취소</option>
                </select>
              </label>
              <button
                className="primary-button"
                type="button"
                onClick={() => changeSelection('new')}
              >
                수동 거래 작성
              </button>
            </div>
            <section className="panel table-panel">
              <QueryState
                loading={false}
                error={null}
                empty={!rows.length}
                emptyTitle="등록된 수동 거래가 없습니다."
                emptyDescription="새 거래를 작성하고 금액을 검토한 뒤 초안으로 저장하세요."
              />
              {rows.length > 0 && (
                <>
                  <table>
                    <thead>
                      <tr>
                        <th>거래일</th>
                        <th>거래처</th>
                        <th>귀속 담당자</th>
                        <th>유형</th>
                        <th>상태</th>
                        <th className="numeric">순거래액</th>
                        <th>작업</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows
                        .slice(visiblePage * 25, (visiblePage + 1) * 25)
                        .map((row) => (
                          <tr key={row.id}>
                            <td>{formatDate(row.businessDate ?? '')}</td>
                            <td>
                              {accounts.find(
                                (account) => account.id === row.accountId,
                              )?.name ?? '거래처 정보 없음'}
                            </td>
                            <td>
                              {users.find((user) => user.id === row.ownerUserId)
                                ?.name ?? '담당자 정보 없음'}
                            </td>
                            <td>{typeLabel(row.transactionType)}</td>
                            <td>
                              <StatusBadge status={row.status ?? 'draft'} />
                            </td>
                            <td className="numeric">
                              {formatManualMoney(row.netSalesAmount ?? 0)}
                            </td>
                            <td>
                              <button
                                type="button"
                                onClick={() =>
                                  row.id && changeSelection(row.id)
                                }
                              >
                                상세 보기
                              </button>
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                  <nav
                    className="manual-sales-pagination"
                    aria-label="수동 거래 페이지"
                  >
                    <span>총 {rows.length}건</span>
                    <button
                      type="button"
                      disabled={!visiblePage}
                      onClick={() => setPage(visiblePage - 1)}
                    >
                      이전
                    </button>
                    <span>
                      {visiblePage + 1} / {Math.ceil(rows.length / 25)}
                    </span>
                    <button
                      type="button"
                      disabled={(visiblePage + 1) * 25 >= rows.length}
                      onClick={() => setPage(visiblePage + 1)}
                    >
                      다음
                    </button>
                  </nav>
                </>
              )}
            </section>
          </>
        ))}
    </main>
  )
}

