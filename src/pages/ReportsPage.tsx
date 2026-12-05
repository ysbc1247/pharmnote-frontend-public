import { Fragment, useId, useState } from 'react'
import type { InternalSupplyProductLineReportResponse, MonthlyReportResponse } from '../api/generated'
import { useApiQuery } from '../api/useApiQuery'
import { useAuth } from '../auth/authContextState'
import { PageHeader } from '../shared/PageHeader'
import { QueryState } from '../shared/QueryState'
import { formatCurrency, formatNumber } from '../shared/format'

export function ReportsPage() {
  const { hasRole } = useAuth()
  const [month, setMonth] = useState(currentMonth())
  const query = useApiQuery<MonthlyReportResponse>(`/api/v1/reports/monthly?month=${month}`)
  const report = query.data
  const isAdmin = hasRole('admin')

  return (
    <main className="page">
      <PageHeader
        eyebrow="실적 분석"
        title="월간 보고서"
        description="매입 경로, 담당자 공급, 상품 판매와 이익을 한 달 기준으로 확인합니다."
        actions={
          <div className="report-controls">
            <label>
              조회 월
              <input
                aria-label="조회 월"
                max={currentMonth()}
                onChange={(event) => setMonth(event.target.value)}
                type="month"
                value={month}
              />
            </label>
            <button className="secondary-button" onClick={() => void query.reload()} type="button">
              새로고침
            </button>
          </div>
        }
      />
      <QueryState
        correlationId={query.correlationId}
        error={query.error}
        loading={query.loading}
        onRetry={() => void query.reload()}
      />
      {report && (
        <div className="report-grid">
          <InternalSupplyReport key={month} month={report.month ?? month} rows={report.internalSupplyBySalesRep ?? []} />
          <ReportSection
            description="창고 입고, 차량 입고, 약국 직송을 구분한 매입처별 실적입니다."
            empty={(report.purchaseBySupplier ?? []).length === 0}
            title="매입처별 매입"
          >
            <table>
              <thead><tr><th>매입처</th><th>매입 경로</th><th className="numeric">수량</th>{isAdmin && <th className="numeric">매입액</th>}</tr></thead>
              <tbody>{(report.purchaseBySupplier ?? []).map((row) => (
                <tr key={`${row.supplierId}-${row.purchaseType}`}>
                  <td><strong>{row.supplierName ?? '매입처 정보 없음'}</strong></td>
                  <td>{purchaseTypeLabel(row.purchaseType)}</td>
                  <td className="numeric">{formatNumber(row.quantity ?? 0)}개</td>
                  {isAdmin && <td className="numeric">{nullableCurrency(row.amount)}</td>}
                </tr>
              ))}</tbody>
            </table>
          </ReportSection>

          <ReportSection
            description="실제 구매 담당자를 기준으로 집계한 매입 실적입니다."
            empty={(report.purchaseByPurchaser ?? []).length === 0}
            title="구매 담당자별 매입"
          >
            <table>
              <thead><tr><th>구매 담당자</th><th>매입 경로</th><th className="numeric">수량</th>{isAdmin && <th className="numeric">매입액</th>}</tr></thead>
              <tbody>{(report.purchaseByPurchaser ?? []).map((row) => (
                <tr key={`${row.purchaserUserId}-${row.purchaseType}`}>
                  <td><strong>{row.purchaserName ?? '담당자 정보 없음'}</strong></td>
                  <td>{purchaseTypeLabel(row.purchaseType)}</td>
                  <td className="numeric">{formatNumber(row.quantity ?? 0)}개</td>
                  {isAdmin && <td className="numeric">{nullableCurrency(row.amount)}</td>}
                </tr>
              ))}</tbody>
            </table>
          </ReportSection>

          <ReportSection
            className="wide"
            description="매입·내부 공급·판매 흐름과 역할별 이익을 상품 단위로 비교합니다. 실매출은 반품과 취소를 반영한 금액입니다."
            empty={(report.productProfitability ?? []).length === 0}
            title="상품별 수량·이익"
          >
            <table>
              <thead>
                <tr>
                  <th>상품</th>
                  <th className="numeric">매입 수량</th>
                  <th className="numeric">내부 공급</th>
                  <th className="numeric">판매 수량</th>
                  <th className="numeric">실매출</th>
                  {isAdmin && <th className="numeric">회사 이익</th>}
                  <th className="numeric">영업 이익</th>
                  {isAdmin && <th className="numeric">총이익</th>}
                </tr>
              </thead>
              <tbody>{(report.productProfitability ?? []).map((row) => (
                <tr key={row.productId}>
                  <td><strong>{row.productName ?? '상품 정보 없음'}</strong></td>
                  <td className="numeric">{formatNumber(row.purchasedQuantity ?? 0)}개</td>
                  <td className="numeric">{formatNumber(row.internalSupplyQuantity ?? 0)}개</td>
                  <td className="numeric">{formatNumber(row.salesQuantity ?? 0)}개</td>
                  <td className="numeric">{formatCurrency(row.salesAmount ?? 0)}</td>
                  {isAdmin && <td className="numeric">{nullableCurrency(row.companyProfit)}</td>}
                  <td className="numeric">{formatCurrency(row.salesRepProfit ?? 0)}</td>
                  {isAdmin && <td className="numeric"><strong>{nullableCurrency(row.totalProfit)}</strong></td>}
                </tr>
              ))}</tbody>
            </table>
          </ReportSection>
        </div>
      )}
    </main>
  )

}

function InternalSupplyReport({ month, rows }: { month: string; rows: NonNullable<MonthlyReportResponse['internalSupplyBySalesRep']> }) {
  const [expandedSalesReps, setExpandedSalesReps] = useState<Set<string>>(new Set())
  const panelId = useId()
  const totalQuantity = rows.reduce((total, row) => total + (row.quantity ?? 0), 0)
  const totalAmount = rows.reduce((total, row) => total + (row.amount ?? 0), 0)

  function toggleSalesRep(salesRepUserId: string) {
    setExpandedSalesReps((current) => {
      const next = new Set(current)
      if (next.has(salesRepUserId)) next.delete(salesRepUserId)
      else next.add(salesRepUserId)
      return next
    })
  }

  return <ReportSection
    className="wide report-internal-supply"
    description={`${month} · 공급일 기준 · 취소와 반품을 반영한 순출고 실적`}
    empty={rows.length === 0}
    emptyMessage={`${month}에 집계된 담당자 내부 공급이 없습니다.`}
    title="영업 담당자 내부 공급"
  >
    <table aria-label="영업 담당자 내부 공급" className="report-supply-table">
      <colgroup><col /><col className="report-quantity-column" /><col className="report-amount-column" /><col className="report-action-column" /></colgroup>
      <thead><tr><th scope="col">담당자</th><th className="numeric" scope="col">공급수량</th><th className="numeric" scope="col">내부 매입금액</th><th scope="col">제품</th></tr></thead>
      <tbody>{rows.map((row) => {
        const id = row.salesRepUserId ?? ''
        const name = row.salesRepName ?? '담당자 정보 없음'
        const expanded = expandedSalesReps.has(id)
        const detailId = `${panelId}-${id}`
        const lines = row.productLines ?? []
        const detailQuantity = lines.reduce((total, line) => total + (line.quantity ?? 0), 0)
        const detailAmount = lines.reduce((total, line) => total + (line.amount ?? 0), 0)
        return <Fragment key={id}>
          <tr className={`report-sales-rep-row${expanded ? ' expanded' : ''}`}>
            <th scope="row">{name}</th>
            <td className={signedClass(row.quantity)}>{formatNumber(row.quantity ?? 0)}</td>
            <td className={signedClass(row.amount)}>{formatCurrency(row.amount ?? 0)}</td>
            <td><button aria-controls={expanded ? detailId : undefined} aria-expanded={expanded} aria-label={`${name} 제품 보기`} className="report-expand-button" onClick={() => toggleSalesRep(id)} type="button">제품 보기 <span aria-hidden="true">{expanded ? '▲' : '▼'}</span></button></td>
          </tr>
          {expanded && <tr className="report-detail-row"><td colSpan={4}>
            <div id={detailId}>
              <p className="report-detail-caption">{name} · {month} 출고 제품</p>
              {lines.length === 0 ? <p className="report-detail-empty">표시할 제품이 없습니다.</p> : <>
                <div className="report-detail-table-wrap"><table aria-label={`${name} 출고 제품`} className="report-detail-table">
                  <colgroup><col /><col className="report-quantity-column" /><col className="report-amount-column" /></colgroup>
                  <thead><tr><th scope="col">종류 · 사이즈</th><th className="numeric" scope="col">월 순출고수량</th><th className="numeric" scope="col">월 순출고금액</th></tr></thead>
                  <tbody>{groupProductLines(lines).map(family => <Fragment key={family.key}>
                    <tr className="report-family-row"><th colSpan={3} scope="rowgroup">{family.name}</th></tr>
                    {family.products.map(product => <Fragment key={product.id}>
                      <tr className="report-product-row"><th colSpan={3} scope="rowgroup">{product.name}</th></tr>
                      {product.lines.map(line => <tr className="report-variant-row" key={line.productVariantId}>
                        <th scope="row">{line.productVariantName ?? '상품 옵션 정보 없음'}</th>
                        <td className={signedClass(line.quantity)}>{formatNumber(line.quantity ?? 0)}</td>
                        <td className={signedClass(line.amount)}>{formatCurrency(line.amount ?? 0)}</td>
                      </tr>)}
                    </Fragment>)}
                  </Fragment>)}</tbody>
                  <tfoot><tr><th scope="row">상세 합계</th><td className={signedClass(detailQuantity)}>{formatNumber(detailQuantity)}</td><td className={signedClass(detailAmount)}>{formatCurrency(detailAmount)}</td></tr></tfoot>
                </table></div>
                <p className="report-detail-note">상세 합계는 상단 담당자 행의 공급수량·내부 매입금액과 일치합니다. 금액을 수량으로 나눈 값은 공식 매입단가가 아닙니다.</p>
              </>}
            </div>
          </td></tr>}
        </Fragment>
      })}</tbody>
      <tfoot><tr><th scope="row">합계</th><td className={signedClass(totalQuantity)}>{formatNumber(totalQuantity)}</td><td className={signedClass(totalAmount)}>{formatCurrency(totalAmount)}</td><td /></tr></tfoot>
    </table>
  </ReportSection>
}

function ReportSection({
  children,
  className = '',
  description,
  empty,
  emptyMessage = '이 기간에 집계할 내역이 없습니다.',
  title,
}: {
  children: React.ReactNode
  className?: string
  description: string
  empty: boolean
  emptyMessage?: string
  title: string
}) {
  return (
    <section className={`panel report-section ${className}`}>
      <div className="panel-heading">
        <div><h2>{title}</h2><p>{description}</p></div>
      </div>
      {empty ? <p className="report-empty">{emptyMessage}</p> : <div className="report-table-wrap">{children}</div>}
    </section>
  )
}

function currentMonth() {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
}

function purchaseTypeLabel(value?: string) {
  if (value === 'warehouse_receipt') return '창고 입고'
  if (value === 'car_receipt') return '차량 입고'
  if (value === 'courier_direct') return '약국 직송'
  return '매입 경로 확인 중'
}

function nullableCurrency(value?: number | null) {
  return value == null ? '조회 권한 없음' : formatCurrency(value)
}

function signedClass(value?: number) {
  return `numeric${(value ?? 0) < 0 ? ' negative' : ''}`
}

function groupProductLines(lines: InternalSupplyProductLineReportResponse[]) {
  const families = new Map<string, {
    key: string
    name: string
    products: Map<string, { id: string; name: string; lines: InternalSupplyProductLineReportResponse[] }>
  }>()
  lines.forEach((line) => {
    const familyKey = line.productFamilyId ?? 'ungrouped'
    const family = families.get(familyKey) ?? {
      key: familyKey,
      name: line.productFamilyName ?? 'Product Family 미지정',
      products: new Map(),
    }
    const productId = line.productId ?? `missing-${line.productVariantId}`
    const product = family.products.get(productId) ?? {
      id: productId,
      name: line.productName ?? '상품 정보 없음',
      lines: [],
    }
    product.lines.push(line)
    family.products.set(productId, product)
    families.set(familyKey, family)
  })
  return [...families.values()].map((family) => ({
    ...family,
    products: [...family.products.values()],
  }))
}
