import { useEffect, useRef, useState } from 'react'
import type { InventoryMovement, StockBalance } from '../api/types'
import { useApiPagedQuery } from '../api/useApiPagedQuery'
import { useAuth } from '../auth/authContextState'
import { ListPagination } from '../shared/ListPagination'
import { QueryState } from '../shared/QueryState'
import { useDialogFocus } from '../shared/useDialogFocus'
import { InventorySearchSelect } from './InventorySearchSelect'
import { balanceValuation, defaultBalanceFilters, filterBalances, inventoryLevel, inventoryLocationLabel, readBalanceFilters, summarizeBalances, type BalanceFilters } from './inventoryBalances'
import { formatDecimalInput, formatDecimalUnits } from './inventoryDecimal'

type Target = { locationId: string; variantId: string }
export function InventoryBalancesWorkspace({ onMovements, onAdjustment }: { onMovements: (target: Target) => void; onAdjustment: (target: Target) => void }) {
  const { hasRole, requestContext, session } = useAuth()
  const showCost = hasRole('admin')
  const key = `pharmnote:inventory-filters:${requestContext?.tenantSubdomain}:${session?.user.id}`
  const [filters, setFilters] = useState<BalanceFilters>(() => readBalanceFilters(key))
  const [page, setPage] = useState(1)
  const [selected, setSelected] = useState<StockBalance | null>(null)
  const query = useApiPagedQuery<StockBalance>('/api/v1/inventory/balances')
  const rows = query.data ?? []
  const locations = [...new Map(rows.filter(row => !filters.locationType || row.stockLocationType === filters.locationType).map(row => [row.stockLocationId, row])).values()]
  const families = [...new Map(rows.filter(row => row.productFamilyId).map(row => [row.productFamilyId!, row.productFamilyName ?? '이름 없는 그룹'])).entries()].sort((a, b) => a[1].localeCompare(b[1], 'ko'))
  const categories = [...new Set(rows.map(row => row.productCategory).filter((value): value is string => Boolean(value)))].sort((a, b) => a.localeCompare(b, 'ko'))
  const visible = filterBalances(rows, filters)
  const summary = summarizeBalances(visible)
  const currentPage = Math.min(page, Math.max(1, Math.ceil(visible.length / 25)))
  useEffect(() => { try { localStorage.setItem(key, JSON.stringify(filters)) } catch { /* Storage is optional; querying still works. */ } }, [key, filters])
  useEffect(() => {
    if (!query.data || query.loading || query.error) return
    setFilters(current => {
      if (current.locationId && !query.data!.some(row => row.stockLocationId === current.locationId && row.stockLocationStatus !== 'inactive' && (!current.locationType || row.stockLocationType === current.locationType))) return { ...current, locationId: '' }
      return current
    })
  }, [query.data, query.loading, query.error])
  const change = (name: keyof BalanceFilters, value: string | boolean) => { setFilters(current => ({ ...current, [name]: value, ...(name === 'locationType' ? { locationId: '' } : {}) })); setPage(1) }
  return <section className="inventory-balances-workspace">
    <div className="inventory-balance-filters">
      <label>위치 유형<select value={filters.locationType} onChange={event => change('locationType', event.target.value)}><option value="">전체</option>{['central_warehouse', 'vehicle', 'return_inspection', 'disposed'].map(type => <option key={type} value={type}>{inventoryLocationLabel(type)}</option>)}</select></label>
      <label>재고 위치<select value={filters.locationId} onChange={event => change('locationId', event.target.value)}><option value="">전체</option>{locations.filter(row => row.stockLocationStatus !== 'inactive').map(row => <option key={row.stockLocationId} value={row.stockLocationId}>{row.stockLocationName ?? '재고 위치'}{row.stockLocationType === 'vehicle' && row.stockLocationOwnerName ? ` · ${row.stockLocationOwnerName}` : ''}</option>)}</select></label>
      <InventorySearchSelect label="제품 그룹(Family)" value={filters.familyId} options={[{ value: '', label: '전체' }, { value: 'ungrouped', label: '그룹 미지정' }, ...families.map(([value, label]) => ({ value, label }))]} onChange={value => change('familyId', value)} />
      <InventorySearchSelect label="카테고리" value={filters.category} options={[{ value: '', label: '전체' }, ...categories.map(value => ({ value, label: value }))]} onChange={value => change('category', value)} />
      <label>재고 상태<select value={filters.level} onChange={event => change('level', event.target.value)}><option value="">전체</option>{['품절', '부족', '적정', '여유', '반품 확인 대기', '폐기 보관'].map(level => <option key={level}>{level}</option>)}</select></label>
      <label>상품 검색<input type="search" placeholder="상품명 · 규격 · SKU" value={filters.search} onChange={event => change('search', event.target.value)} /></label>
      <label className="checkbox-field"><input type="checkbox" checked={filters.includeZero} onChange={event => change('includeZero', event.target.checked)} />0 재고 포함</label>
      <button type="button" className="secondary-button" onClick={() => { setFilters({ ...defaultBalanceFilters }); setPage(1) }}>초기화</button>
    </div>
    <QueryState loading={query.loading} error={query.error} correlationId={query.correlationId} onRetry={() => void query.reload()} />
    {!query.loading && !query.error && <>
      <p className="inventory-balance-summary" role="status">조회 품목 {summary.variants}개 · 재고 위치 {summary.locations}곳 · 품절 {summary.outOfStock}건 · 부족 {summary.lowStock}건{showCost && <> · {summary.unknownCost ? '평가 가능한 금액' : '재고 평가액'} {formatDecimalUnits(summary.amount)}원{summary.unknownCost > 0 && <> · 원가 미확인 {summary.unknownCost}건</>}</>}</p>
      <p className="inventory-level-guide">판매 가능 재고 기준: 0개 품절 · 1–10개 부족 · 11–30개 적정 · 31개 이상 여유. 상품별 최소재고 설정 기준은 아닙니다. 반품 확인 대기·폐기 보관은 판매 가능 재고와 구분합니다.</p>
      <div className="inventory-balances-table"><table><thead><tr><th>제품 그룹</th><th>상품 · 규격 / SKU</th><th>재고 위치</th><th>상태</th><th className="numeric">현재 수량</th>{showCost && <><th className="numeric">평균 단위원가 · 원</th><th className="numeric">재고 평가액 · 원</th></>}<th>최근 이동 일시</th><th>상세</th></tr></thead><tbody>{visible.slice((currentPage - 1) * 25, currentPage * 25).map(row => <tr key={row.id}>
        <td><span className="inventory-family-name" title={row.productFamilyName ?? '미지정'}>{row.productFamilyName ?? '미지정'}</span></td>
        <td><strong>{row.productName ?? row.productVariantName ?? '상품 정보 없음'}</strong><small title={row.variantName ?? undefined}>{variantCaption(row)}</small><small>{row.productSpecification === variantCaption(row) ? '' : row.productSpecification}</small><small>{row.productVariantSku ?? 'SKU 미등록'}</small></td>
        <td><strong>{row.stockLocationName ?? '재고 위치'}</strong><small>{inventoryLocationLabel(row.stockLocationType)}{row.stockLocationOwnerName && ` · ${row.stockLocationOwnerName}`}</small></td>
        <td><span className={`inventory-stock-badge ${inventoryLevel(row.quantity, row.stockLocationType) === '부족' || row.quantity === 0 ? 'warning' : ''}`} title="판매 가능 재고: 0 품절, 10 이하 부족, 30 이하 적정, 30 초과 여유">{inventoryLevel(row.quantity, row.stockLocationType)}</span></td>
        <td className="numeric">{row.quantity.toLocaleString('ko-KR')} {unitLabel(row.baseUnitCode)}</td>
        {showCost && <><td className="numeric">{row.averageUnitCost == null ? '확인 불가' : formatDecimalInput(String(row.averageUnitCost))}</td><td className="numeric">{balanceValuation(row) == null ? '확인 불가' : formatDecimalUnits(balanceValuation(row)!)}</td></>}
        <td>{inventoryDateTime(row.lastMovementAt, session?.tenant.timezone)}</td><td><button type="button" className="secondary-button" aria-label={`${row.productName ?? row.productVariantName} ${row.stockLocationName} 재고 상세`} onClick={() => setSelected(row)}>상세 보기</button></td>
      </tr>)}</tbody></table></div>
      {!visible.length && <p className="inventory-empty">조건에 맞는 재고가 없습니다. 재고 행이 없는 미등록 품목은 품절로 생성하지 않습니다.</p>}
      <ListPagination count={visible.length} page={currentPage} pageSize={25} onChange={setPage} label="현재 재고 페이지" />
    </>}
    {selected && <BalanceDetail row={selected} showCost={showCost} timezone={session?.tenant.timezone} onClose={() => setSelected(null)} onMovements={() => onMovements({ locationId: selected.stockLocationId, variantId: selected.productVariantId })} onAdjustment={() => onAdjustment({ locationId: selected.stockLocationId, variantId: selected.productVariantId })} />}
  </section>
}

function BalanceDetail({ row, showCost, timezone, onClose, onMovements, onAdjustment }: { row: StockBalance; showCost: boolean; timezone?: string; onClose: () => void; onMovements: () => void; onAdjustment: () => void }) {
  const focus = useDialogFocus<HTMLElement>({ onDismiss: onClose })
  const movements = useApiPagedQuery<InventoryMovement>(`/api/v1/inventory/movements?locationId=${encodeURIComponent(row.stockLocationId)}`)
  const recent = (movements.data ?? []).filter(item => item.productVariantId === row.productVariantId).slice(0, 5)
  const closeButton = useRef<HTMLButtonElement>(null)
  return <div className="modal-backdrop"><section {...focus} role="dialog" aria-modal="true" aria-labelledby="inventory-detail-title" tabIndex={-1} className="audit-dialog inventory-balance-detail">
    <header><h2 id="inventory-detail-title">재고 상세</h2><button ref={closeButton} type="button" onClick={onClose}>닫기</button></header>
    <dl><div><dt>제품 그룹</dt><dd>{row.productFamilyName ?? '미지정'}</dd></div><div><dt>상품 · 규격</dt><dd>{row.productName ?? row.productVariantName} · {row.productSpecification ?? row.variantName}</dd></div><div><dt>SKU</dt><dd>{row.productVariantSku ?? 'SKU 미등록'}</dd></div><div><dt>위치</dt><dd>{row.stockLocationName} · {inventoryLocationLabel(row.stockLocationType)}</dd></div><div><dt>현재 수량</dt><dd>{row.quantity.toLocaleString('ko-KR')} {unitLabel(row.baseUnitCode)}</dd></div>{showCost && <><div><dt>평균 단위원가</dt><dd>{row.averageUnitCost == null ? '확인 불가' : `${formatDecimalInput(String(row.averageUnitCost))}원`}</dd></div><div><dt>재고 평가액</dt><dd>{balanceValuation(row) == null ? '확인 불가' : `${formatDecimalUnits(balanceValuation(row)!)}원`}</dd></div></>}</dl>
    <h3>최근 입출고</h3><QueryState loading={movements.loading} error={movements.error} onRetry={() => void movements.reload()} />
    {!movements.loading && !movements.error && <ul>{recent.map(item => <li key={item.id}>{inventoryDateTime(item.occurredAt, timezone)} · {item.signedQuantity > 0 ? '+' : ''}{item.signedQuantity.toLocaleString('ko-KR')} {unitLabel(row.baseUnitCode)}</li>)}{!recent.length && <li>입출고 내역 없음</li>}</ul>}
    <footer><button type="button" className="secondary-button" onClick={onMovements}>입출고 내역 보기</button>{showCost && row.stockLocationStatus !== 'inactive' && <button type="button" className="primary-button" onClick={onAdjustment}>재고 조정</button>}</footer>
  </section></div>
}
function unitLabel(code?: string | null) { return !code || code.toLowerCase() === 'ea' ? '개' : code }
function inventoryDateTime(value: string | null, timezone = 'Asia/Seoul') {
  return value ? new Intl.DateTimeFormat('sv-SE', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(value)) : '—'
}

function variantCaption(row: StockBalance) {
  const name = row.variantName ?? ''
  const product = row.productName ?? ''
  if (name === product) return ''
  if (product && name.startsWith(`${product} `)) return name.slice(product.length + 1)
  return name
}
