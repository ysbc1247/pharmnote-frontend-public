import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { api, ApiError } from '../api/client'
import type {
  CancelCourierRequestRequest,
  CourierStatementResponse,
  CourierUnshippedLineResponse,
  CreateCourierRequestRequest,
  UpdateCourierRequestRequest,
} from '../api/generated'
import type {
  Account,
  CourierRequest,
  Product,
  Supplier,
} from '../api/types'
import { useApiQuery } from '../api/useApiQuery'
import { useApiPagedQuery } from '../api/useApiPagedQuery'
import { useAuth } from '../auth/authContextState'
import { PageHeader } from '../shared/PageHeader'
import { QueryState } from '../shared/QueryState'
import { StatusBadge } from '../shared/StatusBadge'
import { formatCurrency, formatDateTime } from '../shared/format'

interface EditLineValue {
  requestedQuantity: string
  saleUnitPrice: string
}

export function CourierPage() {
  const { hasRole, requestContext } = useAuth()
  const isOperator = hasRole('admin', 'sales_rep')
  const requestsQuery = useApiPagedQuery<CourierRequest>('/api/v1/courier-requests?size=100')
  const accountsQuery = useApiPagedQuery<Account>(
    isOperator ? '/api/v1/accounts?size=100' : null,
  )
  const suppliersQuery = useApiPagedQuery<Supplier>(
    isOperator ? '/api/v1/suppliers?size=100' : null,
  )
  const productsQuery = useApiPagedQuery<Product>(
    isOperator ? '/api/v1/products?size=100' : null,
  )
  const [view, setView] = useState<'requests' | 'unshipped'>('requests')
  const unshippedQuery = useApiQuery<CourierUnshippedLineResponse[]>(
    view === 'unshipped' ? '/api/v1/courier-requests/unshipped?size=100' : null,
  )
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [showCreate, setShowCreate] = useState(false)
  const [accountId, setAccountId] = useState('')
  const [supplierId, setSupplierId] = useState('')
  const [mappingId, setMappingId] = useState('')
  const [variantId, setVariantId] = useState('')
  const [quantity, setQuantity] = useState('')
  const [salePrice, setSalePrice] = useState('')
  const [note, setNote] = useState('')
  const [editingRequest, setEditingRequest] = useState(false)
  const [editLines, setEditLines] = useState<Record<string, EditLineValue>>({})
  const [cancelReason, setCancelReason] = useState('')
  const [statement, setStatement] = useState<CourierStatementResponse | null>(null)
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const requests = requestsQuery.data ?? []
  const selected = requests.find((request) => request.id === selectedId)
    ?? requests[0]
  const selectedSupplier = (suppliersQuery.data ?? [])
    .find((supplier) => supplier.id === supplierId)
  const selectedMapping = selectedSupplier?.productMappings
    .find((mapping) => mapping.id === mappingId)
  const variants = useMemo(
    () => (productsQuery.data ?? [])
      .find((product) => product.id === selectedMapping?.productId)
      ?.variants ?? [],
    [productsQuery.data, selectedMapping?.productId],
  )
  const variantNames = useMemo(
    () => new Map((productsQuery.data ?? []).flatMap((product) =>
      product.variants.map((variant) => [variant.id, variant.displayName] as const),
    )),
    [productsQuery.data],
  )

  useEffect(() => {
    if (selected) {
      setEditLines(Object.fromEntries(selected.lines.map((line) => [
        line.id,
        {
          requestedQuantity: String(line.requestedQuantity),
          saleUnitPrice: String(line.saleUnitPrice),
        },
      ])))
      setEditingRequest(false)
      setCancelReason('')
      setStatement(null)
    }
  }, [selected])

  const createRequest = async (event: FormEvent) => {
    event.preventDefault()
    if (!requestContext) return
    setSaving(true)
    setFormError(null)
    try {
      const body: CreateCourierRequestRequest = {
        accountId,
        supplierId,
        lines: [{
          productVariantId: variantId,
          supplierProductMappingId: mappingId,
          requestedQuantity: Number(quantity),
          saleUnitPrice: Number(salePrice),
        }],
        note: note || null,
        idempotencyKey: crypto.randomUUID(),
      }
      await api.post<CourierRequest, CreateCourierRequestRequest>(
        '/api/v1/courier-requests',
        requestContext,
        body,
      )
      setShowCreate(false)
      setQuantity('')
      setSalePrice('')
      setNote('')
      await requestsQuery.reload()
    } catch (caught) {
      setFormError(
        caught instanceof ApiError ? caught.message : '택배 요청을 만들지 못했습니다.',
      )
    } finally {
      setSaving(false)
    }
  }

  const updateRequest = async () => {
    if (!requestContext || !selected) return
    await runAction(async () => {
      const body: UpdateCourierRequestRequest = {
        lines: selected.lines.map((line) => ({
          productVariantId: line.productVariantId,
          supplierProductMappingId: line.supplierProductMappingId,
          requestedQuantity: Number(editLines[line.id]?.requestedQuantity ?? 0),
          saleUnitPrice: Number(editLines[line.id]?.saleUnitPrice ?? 0),
        })),
        note: selected.note,
      }
      await api.put<CourierRequest, UpdateCourierRequestRequest>(
        `/api/v1/courier-requests/${selected.id}`,
        requestContext,
        body,
      )
      await requestsQuery.reload()
      setEditingRequest(false)
    }, '택배 요청을 변경하지 못했습니다.')
  }

  const cancelRequest = async () => {
    if (!requestContext || !selected || !cancelReason.trim()) return
    await runAction(async () => {
      const body: CancelCourierRequestRequest = { reason: cancelReason.trim() }
      await api.post<CourierRequest, CancelCourierRequestRequest>(
        `/api/v1/courier-requests/${selected.id}/cancellation`,
        requestContext,
        body,
      )
      await requestsQuery.reload()
    }, '택배 요청을 취소하지 못했습니다.')
  }

  const loadStatement = async () => {
    if (!requestContext || !selected) return
    await runAction(async () => {
      const response = await api.get<CourierStatementResponse>(
        `/api/v1/courier-requests/${selected.id}/statement`,
        requestContext,
      )
      setStatement(response.data)
    }, '거래명세서를 불러오지 못했습니다.')
  }

  const runAction = async (work: () => Promise<void>, fallback: string) => {
    setSaving(true)
    setFormError(null)
    try {
      await work()
    } catch (caught) {
      setFormError(caught instanceof ApiError ? caught.message : fallback)
    } finally {
      setSaving(false)
    }
  }

  return (
    <main className="page">
      <PageHeader
        eyebrow="택배"
        title="택배 요청"
        description="택배 요청을 접수하고 출고 진행 상황을 확인합니다. 출고 완료 후 판매 내역이 반영됩니다."
        actions={
          <div className="courier-page-actions">
            <button className="secondary-button" onClick={() => { setView(view === 'requests' ? 'unshipped' : 'requests'); setShowCreate(false) }} type="button">
              {view === 'requests' ? '미출고 모아보기' : '요청 목록'}
            </button>
            {hasRole('sales_rep') && view === 'requests' && (
              <button className="primary-button small" onClick={() => setShowCreate((value) => !value)} type="button">
                {showCreate ? '요청 목록' : '새 택배 요청'}
              </button>
            )}
          </div>
        }
      />
      {view === 'unshipped' ? (
        <section className="panel table-panel">
          <QueryState
            correlationId={unshippedQuery.correlationId}
            empty={!unshippedQuery.loading && !unshippedQuery.error && (unshippedQuery.data ?? []).length === 0}
            emptyDescription="출고 부족이 생기면 약국 후속 처리 대상으로 표시됩니다."
            emptyTitle="미출고 품목이 없습니다."
            error={unshippedQuery.error}
            loading={unshippedQuery.loading}
            onRetry={() => void unshippedQuery.reload()}
          />
          {(unshippedQuery.data ?? []).length > 0 && (
            <table><thead><tr><th>요청일</th><th>약국</th><th>상품</th><th className="numeric">요청</th><th className="numeric">출고</th><th className="numeric">미출고</th></tr></thead>
              <tbody>{(unshippedQuery.data ?? []).map((line) => (
                <tr key={line.courierRequestDetailId}>
                  <td>{formatDateTime(line.requestedAt)}</td>
                  <td>{(accountsQuery.data ?? []).find((account) => account.id === line.accountId)?.name ?? '약국 정보 없음'}</td>
                  <td>{variantNames.get(line.productVariantId ?? '') ?? '상품 정보 없음'}</td>
                  <td className="numeric">{line.requestedQuantity ?? 0}</td>
                  <td className="numeric">{line.shippedQuantity ?? 0}</td>
                  <td className="numeric"><strong>{line.shortageQuantity ?? 0}</strong></td>
                </tr>
              ))}</tbody>
            </table>
          )}
        </section>
      ) : showCreate && hasRole('sales_rep') ? (
        <form className="panel full-form" onSubmit={createRequest}>
          <div className="form-intro">
            <div>
              <p className="eyebrow">배송 정보 확인</p>
              <h2>택배 요청 작성</h2>
            </div>
            <p>등록된 약국 배송지로 발송됩니다. 요청 전에 연락처와 주소를 확인해 주세요.</p>
          </div>
          <div className="form-grid">
            <label>
              약국
              <select required value={accountId} onChange={(event) => setAccountId(event.target.value)}>
                <option value="">약국 선택</option>
                {(accountsQuery.data ?? []).map((account) => (
                  <option key={account.id} value={account.id}>{account.name}</option>
                ))}
              </select>
            </label>
            <label>
              매입처
              <select
                required
                value={supplierId}
                onChange={(event) => {
                  setSupplierId(event.target.value)
                  setMappingId('')
                  setVariantId('')
                }}
              >
                <option value="">매입처 선택</option>
                {(suppliersQuery.data ?? []).map((supplier) => (
                  <option key={supplier.id} value={supplier.id}>{supplier.name}</option>
                ))}
              </select>
            </label>
            <label>
              매입처 취급 상품
              <select
                required
                value={mappingId}
                onChange={(event) => {
                  setMappingId(event.target.value)
                  setVariantId('')
                }}
              >
                <option value="">상품 선택</option>
                {(selectedSupplier?.productMappings ?? []).map((mapping) => (
                  <option key={mapping.id} value={mapping.id}>
                    {mapping.supplierProductName ?? mapping.supplierProductCode ?? '상품명 미등록'}
                  </option>
                ))}
              </select>
            </label>
            <label>
              판매 규격
              <select required value={variantId} onChange={(event) => setVariantId(event.target.value)}>
                <option value="">규격 선택</option>
                {variants.map((variant) => (
                  <option key={variant.id} value={variant.id}>{variant.displayName}</option>
                ))}
              </select>
            </label>
            <label>
              요청 수량
              <input min="1" required type="number" value={quantity} onChange={(event) => setQuantity(event.target.value)} />
            </label>
            <label>
              판매 단가
              <input min="0" required type="number" value={salePrice} onChange={(event) => setSalePrice(event.target.value)} />
            </label>
            <label className="full">
              요청 메모
              <textarea rows={3} value={note} onChange={(event) => setNote(event.target.value)} />
            </label>
          </div>
          {formError && <div className="form-error">{formError}</div>}
          <div className="form-actions">
            <button className="secondary-button" onClick={() => setShowCreate(false)} type="button">취소</button>
            <button className="primary-button small" disabled={saving} type="submit">
              {saving ? '요청 중…' : '택배 요청 등록'}
            </button>
          </div>
        </form>
      ) : (
        <>
          <QueryState
            correlationId={requestsQuery.correlationId}
            empty={!requestsQuery.loading && !requestsQuery.error && requests.length === 0}
            emptyDescription="새 요청이 접수되면 이곳에 표시됩니다."
            emptyTitle="택배 요청이 없습니다."
            error={requestsQuery.error}
            loading={requestsQuery.loading}
            onRetry={() => void requestsQuery.reload()}
          />
          {selected && (
            <section className="courier-layout">
              <div className="panel courier-list">
                {requests.map((request) => (
                  <button
                    className={selected.id === request.id ? 'selected' : ''}
                    key={request.id}
                    onClick={() => setSelectedId(request.id)}
                    type="button"
                  >
                    <div>
                      <strong>{request.recipientName}</strong>
                      <StatusBadge status={request.status} />
                    </div>
                    <span>{formatDateTime(request.requestedAt)} · {request.lines.length}개 품목</span>
                    <small>{request.addressLine1}</small>
                  </button>
                ))}
              </div>
              <div className="panel courier-detail">
                <div className="detail-title">
                  <div>
                    <p className="eyebrow">출고 요청 상세</p>
                    <h2>{selected.recipientName}</h2>
                    <p>{selected.phone} · {selected.addressLine1}</p>
                  </div>
                  <StatusBadge status={selected.status} />
                </div>
                <div>
                  <div className="courier-lines">
                    {selected.lines.map((line) => (
                      <article key={line.id}>
                        <div>
                          <strong>{variantNames.get(line.productVariantId) ?? '상품 규격 정보'}</strong>
                          <span>판매가 {formatCurrency(line.saleUnitPrice)}</span>
                        </div>
                        <dl>
                          <div><dt>요청</dt><dd>{line.requestedQuantity}</dd></div>
                          <div><dt>출고</dt><dd>{line.shippedQuantity}</dd></div>
                          <div><dt>품절</dt><dd>{line.shortageQuantity}</dd></div>
                        </dl>
                        {editingRequest && isOperator && (
                          <div className="completion-inputs">
                            <label>요청 수량<input min="1" required type="number" value={editLines[line.id]?.requestedQuantity ?? ''} onChange={(event) => setEditLines((current) => ({ ...current, [line.id]: { ...current[line.id], requestedQuantity: event.target.value } }))} /></label>
                            <label>판매 단가<input min="0" required type="number" value={editLines[line.id]?.saleUnitPrice ?? ''} onChange={(event) => setEditLines((current) => ({ ...current, [line.id]: { ...current[line.id], saleUnitPrice: event.target.value } }))} /></label>
                          </div>
                        )}
                      </article>
                    ))}
                  </div>
                  {formError && <div className="form-error">{formError}</div>}
                  {isOperator && selected.status === 'requested' && (
                    <div className="courier-request-actions">
                      {editingRequest ? (
                        <>
                          <button className="secondary-button" onClick={() => setEditingRequest(false)} type="button">변경 취소</button>
                          <button className="primary-button small" disabled={saving} onClick={() => void updateRequest()} type="button">요청 변경 저장</button>
                        </>
                      ) : <button className="secondary-button" onClick={() => setEditingRequest(true)} type="button">요청 수량·단가 변경</button>}
                      <label>취소 사유<input placeholder="예: 약국 요청 철회" value={cancelReason} onChange={(event) => setCancelReason(event.target.value)} /></label>
                      <button className="danger-button" disabled={saving || !cancelReason.trim()} onClick={() => void cancelRequest()} type="button">요청 취소</button>
                    </div>
                  )}
                  {selected.status === 'completed' && (
                    <button className="secondary-button" disabled={saving} onClick={() => void loadStatement()} type="button">거래명세서 보기</button>
                  )}
                </div>
                {statement && (
                  <section className="courier-statement" aria-label="거래명세서">
                    <div><p className="eyebrow">거래명세서</p><h3>{statement.recipientName ?? '수령인 정보 없음'}</h3><p>{statement.addressLine1}</p></div>
                    <table><thead><tr><th>상품</th><th>출고 수량</th><th>판매 단가</th></tr></thead>
                      <tbody>{(statement.lines ?? []).map((line) => <tr key={line.productVariantId}><td>{variantNames.get(line.productVariantId ?? '') ?? '상품 정보 없음'}</td><td>{line.shippedQuantity ?? 0}</td><td>{formatCurrency(line.saleUnitPrice ?? 0)}</td></tr>)}</tbody>
                    </table>
                    <small>구매 원가와 이익 정보는 거래명세서에 포함되지 않습니다.</small>
                  </section>
                )}
              </div>
            </section>
          )}
        </>
      )}
    </main>
  )
}
