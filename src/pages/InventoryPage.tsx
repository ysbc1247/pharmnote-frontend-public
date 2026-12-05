import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { InventoryBalancesWorkspace } from '../inventory/InventoryBalancesWorkspace'
import type { InventoryMovement } from '../api/types'
import { useApiPagedQuery } from '../api/useApiPagedQuery'
import { useAuth } from '../auth/authContextState'
import { InventoryOpeningWorkspace } from '../inventory/InventoryOpeningWorkspace'
import { InventoryAdjustmentWorkspace } from '../inventory/InventoryAdjustmentWorkspace'
import { PageHeader } from '../shared/PageHeader'
import { QueryState } from '../shared/QueryState'
import { ListPagination } from '../shared/ListPagination'
import '../inventory/inventoryLifecycle.css'
import { formatCurrency, formatDateTime, formatNumber } from '../shared/format'

type InventoryTab = 'balances' | 'movements' | 'adjustment' | 'opening'

export function InventoryPage() {
  const { hasRole, requestContext, session } = useAuth()
  const [params, setParams] = useSearchParams()
  const tab = (['balances', 'movements', 'adjustment', 'opening'].includes(params.get('tab') ?? '') ? params.get('tab') : 'balances') as InventoryTab
  const target = { locationId: params.get('locationId') ?? '', variantId: params.get('productVariantId') ?? '' }
  const openTarget = (next: InventoryTab, value: typeof target) => { setParams({ tab: next, locationId: value.locationId, productVariantId: value.variantId }); setPage(1); setSearch('') }
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const movementsQuery = useApiPagedQuery<InventoryMovement>(tab === 'movements' ? `/api/v1/inventory/movements${target.locationId ? `?locationId=${encodeURIComponent(target.locationId)}` : ''}` : null)
  const listQuery = movementsQuery
  const listTab = tab === 'movements'
  const needle = search.trim().toLocaleLowerCase('ko-KR')

  const movements = (movementsQuery.data ?? []).filter((item) => (!target.variantId || item.productVariantId === target.variantId) && (!needle || [item.stockLocationName, item.productVariantName, movementTypeLabel(item.movementType)].some((value) => value?.toLocaleLowerCase('ko-KR').includes(needle))))
  const count = movements.length
  const currentPage = Math.min(page, Math.max(1, Math.ceil(count / 25)))
  const changeTab = (next: InventoryTab) => { setParams({ tab: next }); setPage(1); setSearch('') }

  return (
    <main className="page inventory-page" data-screen={`QA22-ADMIN-${tab.toUpperCase()}`}>
      <PageHeader
        eyebrow="재고"
        title="재고 운영"
        description="현재 수량과 입출고 내역을 확인하고 사유를 남겨 재고 수량을 조정합니다."
        actions={<div className="segmented-control inventory-tabs" role="tablist" aria-label="재고 업무">
          <Tab active={tab === 'balances'} label="현재 재고" onClick={() => changeTab('balances')} />
          <Tab active={tab === 'movements'} label="입출고 내역" onClick={() => changeTab('movements')} />
          {hasRole('admin') && <Tab active={tab === 'opening'} label="중앙창고 초기재고" onClick={() => changeTab('opening')} />}
          {hasRole('admin') && <Tab active={tab === 'adjustment'} label="재고 조정" onClick={() => changeTab('adjustment')} />}
        </div>}
      />

      {listTab && <QueryState correlationId={listQuery.correlationId} error={listQuery.error} loading={listQuery.loading} onRetry={() => void listQuery.reload()} />}
      {tab === 'movements' && (target.locationId || target.variantId) && <p role="status">선택한 상품 · 재고 위치의 입출고 내역 <button type="button" onClick={() => setParams({ tab: 'movements' })}>전체 내역 보기</button></p>}
      {listTab && <label className="inventory-list-search">재고 검색<input aria-label="재고 검색" onChange={(event) => { setSearch(event.target.value); setPage(1) }} placeholder="재고 위치, 상품명, 상품 코드 검색" type="search" value={search} /></label>}
      {tab === 'balances' && <InventoryBalancesWorkspace key={`${requestContext?.tenantSubdomain}:${session?.user.id}`} onMovements={value => openTarget('movements', value)} onAdjustment={value => openTarget('adjustment', value)} />}
      {tab === 'movements' && !movementsQuery.loading && !movementsQuery.error && <MovementTable movements={movements.slice((currentPage - 1) * 25, currentPage * 25)} showCost={hasRole('admin')} />}
      {listTab && !listQuery.loading && !listQuery.error && <ListPagination count={count} label="재고 목록 페이지" onChange={setPage} page={currentPage} pageSize={25} />}
      {tab === 'opening' && hasRole('admin') && <InventoryOpeningWorkspace key={`${requestContext?.tenantSubdomain}:${session?.user.id}`} />}
      {tab === 'adjustment' && hasRole('admin') && <InventoryAdjustmentWorkspace key={`${requestContext?.tenantSubdomain}:${session?.user.id}:${target.locationId}:${target.variantId}`} initialLocationId={target.locationId} initialVariantId={target.variantId} />}
    </main>
  )
}

function Tab({ active, label, onClick }: { active: boolean; label: string; onClick: () => void }) {
  return <button aria-selected={active} className={active ? 'active' : ''} onClick={onClick} role="tab" type="button">{label}</button>
}

function MovementTable({ movements, showCost }: { movements: InventoryMovement[]; showCost: boolean }) {
  if (movements.length === 0) return <EmptyState title="표시할 입출고 내역이 없습니다" description="재고가 이동하면 최근 내역부터 표시됩니다." />
  return <section className="panel table-panel"><div className="report-table-wrap"><table><thead><tr><th>발생 시각</th><th>유형</th><th>위치 / 상품</th><th className="numeric">증감</th>{showCost && <th className="numeric">원가</th>}<th>업무</th></tr></thead><tbody>{movements.map((movement) => <tr key={movement.id}><td>{formatDateTime(movement.occurredAt)}</td><td><span className="movement-type">{movementTypeLabel(movement.movementType)}</span></td><td><strong>{movement.stockLocationName ?? '이름 없는 재고 위치'}</strong><small>{movement.productVariantName ?? '이름 없는 상품'}</small></td><td className={`numeric strong ${movement.signedQuantity < 0 ? 'negative' : 'positive'}`}>{movement.signedQuantity > 0 ? '+' : ''}{formatNumber(movement.signedQuantity)}</td>{showCost && <td className="numeric">{nullableCurrency(movement.unitCostSnapshot)}</td>}<td>{movementSourceLabel(movement.sourceType)}</td></tr>)}</tbody></table></div></section>
}

function EmptyState({ title, description, compact = false }: { title: string; description: string; compact?: boolean }) {
  return <div className={`inventory-empty${compact ? ' compact' : ''}`}><strong>{title}</strong><p>{description}</p></div>
}

function nullableCurrency(value: number | null) {
  return value == null ? '조회할 수 없음' : formatCurrency(value)
}

function movementTypeLabel(type: string) {
  const labels: Record<string, string> = {
    opening: '초기 재고', purchase_in: '매입 입고', supply_out: '차량 보충 출고',
    supply_in: '차량 보충 입고', sale_out: '판매 출고', sample_out: '샘플 출고',
    return_pending_in: '반품 접수', return_available_in: '반품 재입고',
    return_disposed_out: '반품 폐기', adjustment_in: '수량 증가',
    adjustment_out: '수량 감소', reversal: '취소 복원',
  }
  return labels[type] ?? '기타 변경'
}

function movementSourceLabel(type: string) {
  const labels: Record<string, string> = {
    showcase_seed: '초기 등록', purchase_transaction: '매입', internal_supply: '차량 보충',
    sales_transaction: '판매·반품', return_inspection: '반품 확인',
    inventory_adjustment: '수량 조정', inventory_count: '재고 실사',
  }
  return labels[type] ?? '기타 업무'
}

