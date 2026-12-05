import { useEffect, useRef, useState } from 'react'
import { ApiError } from '../../api/client'
import { manualSalesApi, type ManualSalesInput } from '../../api/manualSales'
import type { ManualSalesTransactionDto, SalesTransactionResponse } from '../../api/generated'
import type { Account, Product, AdminUser } from '../../api/types'
import { useApiPagedQuery } from '../../api/useApiPagedQuery'
import { useAuth } from '../../auth/authContextState'
import { StatusBadge } from '../../shared/StatusBadge'
import { formatDate, formatDateTime } from '../../shared/format'
import { priceSourceLabel, typeLabel, formatManualMoney } from './manualSalesLabels'

interface DraftLine {
  key: string
  productVariantId: string
  lineAction: string
  quantity: string
  unitPrice: string
  priceOverrideReason: string
  originalSalesTransactionDetailId: string
  returnReasonCode: string
  unlinkedReturnReason: string
  memo: string
}
const newLine = (): DraftLine => ({
  key: crypto.randomUUID(),
  productVariantId: '',
  lineAction: 'sale',
  quantity: '1',
  unitPrice: '',
  priceOverrideReason: '',
  originalSalesTransactionDetailId: '',
  returnReasonCode: '',
  unlinkedReturnReason: '',
  memo: '',
})
export function ManualSalesEditor({
  initial,
  accounts,
  users,
  products,
  onClose,
  onSaved,
}: {
  initial: ManualSalesTransactionDto | null
  accounts: Account[]
  users: AdminUser[]
  products: Product[]
  onClose: () => void
  onSaved: (saved: ManualSalesTransactionDto) => Promise<void>
}) {
  const { requestContext, session } = useAuth()
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: session?.tenant.timezone ?? 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
  const [accountId, setAccountId] = useState(initial?.accountId ?? '')
  const [ownerUserId, setOwnerUserId] = useState(initial?.ownerUserId ?? '')
  const [date, setDate] = useState(initial?.businessDate ?? today)
  const [reason, setReason] = useState(initial?.manualEntryReason ?? '')
  const [memo, setMemo] = useState(initial?.memo ?? '')
  const [lines, setLines] = useState<DraftLine[]>(
    initial?.lines?.map((line) => ({
      ...newLine(),
      productVariantId: line.productVariantId ?? '',
      lineAction: line.lineAction ?? 'sale',
      quantity: String(line.quantity ?? 1),
      unitPrice: String(line.unitPrice ?? ''),
      priceOverrideReason: line.priceOverrideReason ?? '',
      originalSalesTransactionDetailId:
        line.originalSalesTransactionDetailId ?? '',
      returnReasonCode: line.returnReasonCode ?? '',
      unlinkedReturnReason: line.unlinkedReturnReason ?? '',
      memo: line.memo ?? '',
    })) ?? [newLine()],
  )
  const [preview, setPreview] = useState<ManualSalesTransactionDto | null>(
    initial,
  )
  const [dirty, setDirty] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [correlation, setCorrelation] = useState<string | null>(null)
  const [confirmPost, setConfirmPost] = useState(false)
  const [discard, setDiscard] = useState(false)
  const [stale, setStale] = useState(false)
  const alive = useRef(true)
  const operation = useRef<{ signature: string; key: string } | null>(null)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])
  const originalSales = useApiPagedQuery<SalesTransactionResponse>(
    accountId
      ? `/api/v1/sales-transactions?accountId=${encodeURIComponent(accountId)}`
      : null,
  )
  const editable = !initial || initial.status === 'draft'
  const variants = products.flatMap((product) =>
    product.variants.map((variant) => ({
      ...variant,
      label: `${product.name}${variant.variantName && !product.name.includes(variant.variantName) ? ` · ${variant.variantName}` : ''}`,
      productStatus: product.status,
    })),
  )
  const eligibleOriginals = (variantId: string) =>
    (originalSales.data ?? [])
      .filter((sale) => sale.status === 'posted' && !sale.originalTransactionId)
      .flatMap((sale) =>
        (sale.details ?? [])
          .filter(
            (line) =>
              line.lineType === 'sale' &&
              line.productVariantId === variantId &&
              (line.remainingReturnQuantity ?? 0) > 0,
          )
          .map((line) => ({ ...line, transactionAt: sale.transactionAt })),
      )
  const changed = () => {
    setDirty(true)
    setPreview(null)
    setError(null)
    setConfirmPost(false)
  }
  const updateLine = (key: string, patch: Partial<DraftLine>) => {
    changed()
    setLines((current) =>
      current.map((line) => (line.key === key ? { ...line, ...patch } : line)),
    )
  }
  const body: ManualSalesInput = {
    accountId,
    ownerUserId,
    businessDate: date,
    manualEntryReason: reason.trim(),
    memo: memo.trim() || null,
    lines: lines.map((line) => ({
      productVariantId: line.productVariantId,
      lineAction: line.lineAction,
      quantity: Number(line.quantity),
      unitPrice:
        line.lineAction === 'sample'
          ? 0
          : line.unitPrice === ''
            ? null
            : Number(line.unitPrice),
      priceOverrideReason: line.priceOverrideReason.trim() || null,
      originalSalesTransactionDetailId:
        line.originalSalesTransactionDetailId || null,
      returnReasonCode: line.returnReasonCode.trim() || null,
      unlinkedReturnReason: line.unlinkedReturnReason.trim() || null,
      memo: line.memo.trim() || null,
    })),
  }
  const validate = () => {
    if (!accountId || !ownerUserId || !reason.trim())
      return '거래처, 귀속 담당자와 수동 등록 사유를 입력해 주세요.'
    const parsedDate = new Date(`${date}T12:00:00Z`)
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      date > today ||
      !Number.isFinite(parsedDate.getTime()) ||
      parsedDate.toISOString().slice(0, 10) !== date
    )
      return '오늘까지의 유효한 거래일을 선택해 주세요.'
    if (
      !lines.length ||
      lines.some(
        (line) =>
          !line.productVariantId ||
          !Number.isSafeInteger(Number(line.quantity)) ||
          Number(line.quantity) <= 0 || Number(line.quantity) > 2147483647,
      )
    )
      return '모든 품목의 상품과 1 이상의 정수 수량을 입력해 주세요.'
    if (
      lines.some((line) => line.lineAction === 'sample') &&
      lines.some((line) => line.lineAction !== 'sample')
    )
      return '샘플은 판매·반품과 나누어 등록해 주세요.'
    if (
      lines.some(
        (line) =>
          line.unitPrice !== '' &&
          (!Number.isFinite(Number(line.unitPrice)) ||
            Number(line.unitPrice) < 0 ||
            (line.lineAction === 'sale' && Number(line.unitPrice) === 0)),
      )
    )
      return '판매 단가는 0보다 큰 금액을 입력하거나 추천 단가를 적용해 주세요.'
    if (
      lines.some(
        (line) =>
          line.lineAction === 'return' &&
          (!line.returnReasonCode.trim() ||
            (!line.originalSalesTransactionDetailId &&
              !line.unlinkedReturnReason.trim())),
      )
    )
      return '반품 사유와 원거래를 선택하거나 원거래 없이 반품하는 사유를 입력해 주세요.'
    return null
  }
  const run = async (kind: 'preview' | 'save' | 'post') => {
    if (!requestContext || busy || !editable) return
    const problem = validate()
    if (problem) {
      setError(problem)
      return
    }
    if (kind === 'save' && !preview) return
    if (
      kind === 'post' &&
      (!initial?.id ||
        dirty ||
        stale ||
        !confirmPost ||
        initial.version == null)
    )
      return
    setBusy(kind)
    setError(null)
    setCorrelation(null)
    const signature = JSON.stringify({
      kind,
      body,
      id: initial?.id,
      version: initial?.version,
    })
    if (operation.current?.signature !== signature)
      operation.current = { signature, key: crypto.randomUUID() }
    try {
      const result =
        kind === 'preview'
          ? await manualSalesApi.preview(requestContext, body)
          : kind === 'post'
            ? await manualSalesApi.post(
                requestContext,
                initial!.id!,
                initial!.version!,
                operation.current.key,
              )
            : initial?.id
              ? await manualSalesApi.update(
                  requestContext,
                  initial.id,
                  body,
                  initial.version ?? 0,
                  operation.current.key,
                )
              : await manualSalesApi.create(
                  requestContext,
                  body,
                  operation.current.key,
                )
      if (!alive.current) return
      setPreview(result.data)
      if (kind !== 'preview') setStale(false)
      if (kind !== 'preview') {
        setDirty(false)
        setConfirmPost(false)
        await onSaved(result.data)
      }
    } catch (caught) {
      if (!alive.current) return
      setError(
        caught instanceof ApiError
          ? caught.message
          : '거래를 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.',
      )
      if (caught instanceof ApiError) {
        setCorrelation(caught.correlationId ?? null)
        if (caught.isConflict) {
          setStale(true)
          setConfirmPost(false)
          setPreview(null)
        }
      }
    } finally {
      if (alive.current) setBusy(null)
    }
  }
  return (
    <section className="manual-sales-editor">
      <header className="manual-sales-editor-heading">
        <div>
          <h2>{initial?.salesTransactionNo ?? '새 수동 거래'}</h2>
          <p>
            {editable
              ? '초안 저장 후 검토를 마치고 거래를 확정해 주세요.'
              : '확정한 거래는 수정할 수 없습니다. 정정이 필요하면 거래 내역에서 취소 후 새로 등록해 주세요.'}
          </p>
        </div>
        <StatusBadge status={initial?.status ?? 'draft'} />
        <button
          className="secondary-button"
          disabled={!!busy}
          type="button"
          onClick={() => (dirty ? setDiscard(true) : onClose())}
        >
          목록으로
        </button>
      </header>
      {discard && (
        <div className="manual-sales-discard" role="alert">
          <p>저장하지 않은 변경을 닫으시겠어요?</p>
          <button type="button" onClick={() => setDiscard(false)}>
            계속 작성
          </button>
          <button className="danger-button" type="button" onClick={onClose}>
            변경 닫기
          </button>
        </div>
      )}
      {error && (
        <div className="form-error" role="alert">
          {error}
          {correlation && <small>문의 코드 {correlation}</small>}
          {stale && (
            <p>
              금액을 다시 확인하고 초안을 저장한 뒤 확정해 주세요. 다른 관리자가
              수정한 경우 목록에서 최신 초안을 다시 여세요.
            </p>
          )}
        </div>
      )}
      <fieldset
        className="manual-sales-fields panel"
        disabled={!!busy || !editable}
      >
        <legend>거래 기본 정보</legend>
        <label>
          거래처 *
          <select
            aria-label="수동 거래처"
            value={accountId}
            onChange={(event) => {
              changed()
              setAccountId(event.target.value)
              const selected = accounts.find(
                (account) => account.id === event.target.value,
              )
              setOwnerUserId(selected?.ownerUserId ?? '')
              setLines((current) =>
                current.map((line) => ({
                  ...line,
                  originalSalesTransactionDetailId: '',
                  unitPrice: '',
                })),
              )
            }}
          >
            <option value="">거래처 선택</option>
            {accounts
              .filter(
                (account) =>
                  account.status === 'active' || account.id === accountId,
              )
              .map((account) => (
                <option key={account.id} value={account.id}>
                  {account.name}
                </option>
              ))}
          </select>
        </label>
        <label>
          귀속 담당자 *
          <select
            aria-label="귀속 담당자"
            value={ownerUserId}
            onChange={(event) => {
              changed()
              setOwnerUserId(event.target.value)
            }}
          >
            <option value="">영업 담당자 선택</option>
            {users
              .filter(
                (user) =>
                  (user.status === 'active' &&
                    user.roles.includes('sales_rep')) ||
                  user.id === ownerUserId,
              )
              .map((user) => (
                <option key={user.id} value={user.id}>
                  {user.name}
                </option>
              ))}
          </select>
          <small>
            거래와 차량 재고를 반영할 담당자입니다. 실제 등록자는 별도로
            기록됩니다.
          </small>
        </label>
        <label>
          거래일 *
          <input
            aria-label="수동 거래일"
            type="date"
            max={today}
            value={date}
            onChange={(event) => {
              changed()
              setDate(event.target.value)
            }}
          />
        </label>
        <label className="manual-sales-wide">
          수동 등록 사유 *
          <textarea
            aria-label="수동 등록 사유"
            rows={2}
            maxLength={1000}
            value={reason}
            onChange={(event) => {
              changed()
              setReason(event.target.value)
            }}
            placeholder={
              date < today
                ? '지난 날짜로 등록해야 하는 사유를 적어 주세요.'
                : '누락 또는 정정이 필요한 이유를 적어 주세요.'
            }
          />
        </label>
        <label className="manual-sales-wide">
          메모
          <textarea
            aria-label="거래 메모"
            rows={2}
            maxLength={1000}
            value={memo}
            onChange={(event) => {
              changed()
              setMemo(event.target.value)
            }}
          />
        </label>
      </fieldset>
      <section className="manual-sales-lines">
        <header>
          <h2>거래 품목</h2>
          <p>
            수량은 최소 재고 단위의 낱개 수량입니다. 샘플은 별도 거래로 등록해
            주세요.
          </p>
        </header>
        {lines.map((line, index) => {
          const variant = variants.find(
            (item) => item.id === line.productVariantId,
          )
          const originals = eligibleOriginals(line.productVariantId)
          const linked = !!line.originalSalesTransactionDetailId
          return (
            <fieldset
              className="panel manual-sales-line"
              disabled={!!busy || !editable}
              key={line.key}
            >
              <legend>품목 {index + 1}</legend>
              <div className="manual-sales-line-main">
                <label>
                  유형
                  <select
                    aria-label={`품목 ${index + 1} 유형`}
                    value={line.lineAction}
                    onChange={(event) =>
                      updateLine(line.key, {
                        lineAction: event.target.value,
                        originalSalesTransactionDetailId: '',
                        unitPrice: event.target.value === 'sample' ? '0' : '',
                        priceOverrideReason: '',
                        returnReasonCode: '',
                        unlinkedReturnReason: '',
                      })
                    }
                  >
                    <option value="sale">판매</option>
                    <option value="return">반품</option>
                    <option value="sample">샘플</option>
                  </select>
                </label>
                <label className="manual-sales-product">
                  상품 · 규격
                  <select
                    aria-label={`품목 ${index + 1} 상품`}
                    value={line.productVariantId}
                    onChange={(event) =>
                      updateLine(line.key, {
                        productVariantId: event.target.value,
                        originalSalesTransactionDetailId: '',
                        unitPrice: line.lineAction === 'sample' ? '0' : '',
                      })
                    }
                  >
                    <option value="">상품 선택</option>
                    {variants
                      .filter(
                        (item) =>
                          (item.status === 'active' &&
                            item.productStatus === 'active') ||
                          item.id === line.productVariantId,
                      )
                      .map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.label}
                        </option>
                      ))}
                  </select>
                </label>
                <label>
                  수량{variant?.baseUnit && ` (${variant.baseUnit})`}
                  <input
                    aria-label={`품목 ${index + 1} 수량`}
                    type="number"
                    min={1}
                    step={1}
                    value={line.quantity}
                    onChange={(event) =>
                      updateLine(line.key, { quantity: event.target.value })
                    }
                  />
                </label>
                <label>
                  단가
                  <input
                    aria-label={`품목 ${index + 1} 단가`}
                    type="number"
                    min={line.lineAction === 'sale' ? 0.0001 : 0}
                    step="0.0001"
                    disabled={linked || line.lineAction === 'sample'}
                    placeholder="추천 단가 자동 적용"
                    value={line.unitPrice}
                    onChange={(event) =>
                      updateLine(line.key, { unitPrice: event.target.value })
                    }
                  />
                </label>
                <button
                  className="secondary-button"
                  type="button"
                  disabled={lines.length === 1}
                  onClick={() => {
                    changed()
                    setLines((current) =>
                      current.filter((item) => item.key !== line.key),
                    )
                  }}
                >
                  품목 삭제
                </button>
              </div>
              {line.lineAction === 'return' && (
                <div className="manual-sales-return">
                  <label>
                    원거래
                    <select
                      aria-label={`품목 ${index + 1} 원거래`}
                      disabled={originalSales.loading}
                      value={line.originalSalesTransactionDetailId}
                      onChange={(event) => {
                        const original = originals.find(
                          (item) => item.id === event.target.value,
                        )
                        updateLine(line.key, {
                          originalSalesTransactionDetailId: event.target.value,
                          unitPrice: original
                            ? String(original.unitPriceSnapshot ?? '')
                            : '',
                          priceOverrideReason: '',
                        })
                      }}
                    >
                      <option value="">원거래 없이 반품</option>
                      {linked &&
                        !originals.some(
                          (original) =>
                            original.id ===
                            line.originalSalesTransactionDetailId,
                        ) && (
                          <option value={line.originalSalesTransactionDetailId}>
                            연결된 원거래
                          </option>
                        )}
                      {originals.map((original) => (
                        <option key={original.id} value={original.id}>
                          {formatDate(original.transactionAt ?? null)} ·{' '}
                          {formatManualMoney(original.unitPriceSnapshot ?? 0, 4)} ·
                          반품 가능 {original.remainingReturnQuantity}개
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    반품 사유
                    <input
                      aria-label={`품목 ${index + 1} 반품 사유`}
                      maxLength={50}
                      placeholder="반품하는 이유를 입력해 주세요"
                      value={line.returnReasonCode}
                      onChange={(event) =>
                        updateLine(line.key, {
                          returnReasonCode: event.target.value,
                        })
                      }
                    />
                  </label>
                  {!linked && (
                    <label className="manual-sales-wide">
                      원거래 없는 반품 사유
                      <textarea
                        aria-label={`품목 ${index + 1} 원거래 없는 반품 사유`}
                        maxLength={500}
                        rows={2}
                        value={line.unlinkedReturnReason}
                        onChange={(event) =>
                          updateLine(line.key, {
                            unlinkedReturnReason: event.target.value,
                          })
                        }
                      />
                      <small>
                        원거래 단가를 확인할 수 없습니다. 적용 단가와 반품
                        사유를 다시 확인해 주세요.
                      </small>
                    </label>
                  )}
                  {originalSales.error && (
                    <p className="form-error">
                      {originalSales.error}
                      <button
                        type="button"
                        onClick={() => void originalSales.reload()}
                      >
                        원거래 다시 불러오기
                      </button>
                    </p>
                  )}
                </div>
              )}
              {line.lineAction !== 'sample' && !linked && (
                <label>
                  단가 변경 사유
                  <textarea
                    aria-label={`품목 ${index + 1} 단가 변경 사유`}
                    rows={2}
                    maxLength={500}
                    value={line.priceOverrideReason}
                    onChange={(event) =>
                      updateLine(line.key, {
                        priceOverrideReason: event.target.value,
                      })
                    }
                    placeholder="추천 단가와 다르게 적용할 경우 입력해 주세요."
                  />
                </label>
              )}
            </fieldset>
          )
        })}
        {editable && (
          <button
            className="secondary-button"
            disabled={!!busy || lines.length >= 100}
            type="button"
            onClick={() => {
              changed()
              setLines((current) => [
                ...current,
                {
                  ...newLine(),
                  ...(current.every((item) => item.lineAction === 'sample')
                    ? { lineAction: 'sample', unitPrice: '0' }
                    : {}),
                },
              ])
            }}
          >
            품목 추가
          </button>
        )}
      </section>
      {preview && (
        <section
          className="panel manual-sales-preview"
          aria-label="거래 금액 검토"
        >
          <header>
            <h2>
              {initial?.status === 'posted' ? '확정 거래' : '거래 금액 검토'}
            </h2>
            <span>{typeLabel(preview.transactionType)}</span>
          </header>
          <div className="manual-sales-totals">
            <div>
              <span>판매액</span>
              <strong>{formatManualMoney(preview.grossSaleAmount ?? 0)}</strong>
            </div>
            <div>
              <span>반품액</span>
              <strong>{formatManualMoney(preview.returnAmount ?? 0)}</strong>
            </div>
            <div>
              <span>순거래액</span>
              <strong>{formatManualMoney(preview.netSalesAmount ?? 0)}</strong>
            </div>
          </div>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>상품</th>
                  <th>유형</th>
                  <th className="numeric">수량</th>
                  <th className="numeric">적용 단가</th>
                  <th>단가 기준</th>
                  <th className="numeric">금액</th>
                </tr>
              </thead>
              <tbody>
                {preview.lines?.map((line, index) => (
                  <tr key={line.id ?? index}>
                    <td>
                      {variants.find(
                        (item) => item.id === line.productVariantId,
                      )?.label ?? '상품 정보 없음'}
                    </td>
                    <td>{typeLabel(line.lineAction)}</td>
                    <td className="numeric">{line.quantity}</td>
                    <td className="numeric">
                      {formatManualMoney(line.unitPrice ?? 0, 4)}
                    </td>
                    <td>
                      {priceSourceLabel(line.priceSourceType)}
                      <small>
                        {formatDate(line.priceReferenceDate ?? '')} · 추천{' '}
                        {formatManualMoney(line.recommendedSaleUnitPrice ?? 0, 4)}
                      </small>
                    </td>
                    <td className="numeric">
                      {formatManualMoney(line.amount ?? 0)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {initial?.createdAt && (
            <p className="manual-sales-provenance">
              등록{' '}
              {users.find((user) => user.id === initial.createdByUserId)
                ?.name ?? '등록자 정보 없음'}{' '}
              · {formatDateTime(initial.createdAt)}
              {initial.postedAt &&
                ` / 확정 ${users.find((user) => user.id === initial.postedByUserId)?.name ?? '확정자 정보 없음'} · ${formatDateTime(initial.postedAt)}`}
            </p>
          )}
        </section>
      )}
      {editable && (
        <footer className="manual-sales-actions">
          <button
            className="secondary-button"
            disabled={!!busy}
            type="button"
            onClick={() => void run('preview')}
          >
            {busy === 'preview' ? '금액 확인 중…' : '금액 미리보기'}
          </button>
          <button
            className="primary-button"
            disabled={!!busy || !preview}
            type="button"
            onClick={() => void run('save')}
          >
            {busy === 'save' ? '초안 저장 중…' : '초안 저장'}
          </button>
          {initial?.id && (
            <>
              <label>
                <input
                  type="checkbox"
                  checked={confirmPost}
                  disabled={!!busy || dirty || stale || !preview}
                  onChange={(event) => setConfirmPost(event.target.checked)}
                />
                거래 내용과 담당자별 재고·미수금 반영을 확인했습니다.
              </label>
              <button
                className="primary-button"
                disabled={!!busy || dirty || stale || !confirmPost || !preview}
                type="button"
                onClick={() => void run('post')}
              >
                {busy === 'post' ? '확정 중…' : '거래 확정'}
              </button>
            </>
          )}
        </footer>
      )}
    </section>
  )
}

