import { Link } from 'react-router-dom'
import type { OperationalOverviewResponse } from '../api/generated'
import { formatCurrency, formatDateTime, formatNumber } from '../shared/format'

export function OperationalOverview({ overview, receivableBalance }: {
  overview: OperationalOverviewResponse
  receivableBalance: number | undefined
}) {
  const count = (value: number | undefined) => formatNumber(value ?? 0)
  const visitParams = new URLSearchParams({ status: 'scheduled' })
  if (overview.businessDate) visitParams.set('from', overview.businessDate)
  if (overview.visitWindowEndDate) visitParams.set('to', overview.visitWindowEndDate)
  const overdueParams = new URLSearchParams({ status: 'scheduled' })
  if (overview.businessDate) {
    const yesterday = new Date(`${overview.businessDate}T00:00:00Z`)
    yesterday.setUTCDate(yesterday.getUTCDate() - 1)
    overdueParams.set('to', yesterday.toISOString().slice(0, 10))
  }
  const cards = [
    { label: '사용자', value: count(overview.activeUserCount), unit: '명 활성', note: `잠금 ${count(overview.lockedUserCount)}명 · 활성화 대기 ${count(overview.pendingActivationUserCount)}명`, to: '/admin/users' },
    { label: '거래처', value: count(overview.activeAccountCount), unit: '곳 활성', note: `담당 ${count(overview.salesRepCount)}명 · 사용 중지 ${count(overview.inactiveAccountCount)}곳`, to: '/admin/accounts' },
    { label: '제품', value: count(overview.activeProductCount), unit: '개 활성', note: `활성화 조건 미충족 ${count(overview.notReadyProductCount)}개`, to: '/admin/products' },
    { label: '매입처', value: count(overview.activeSupplierCount), unit: '곳 활성', note: `직배송 가능 ${count(overview.courierSupplierCount)}곳`, to: '/admin/suppliers' },
    { label: '향후 7일 방문 예정', value: count(overview.upcomingVisitCount), unit: '건', note: `${overview.businessDate} ~ ${overview.visitWindowEndDate}`, to: `/admin/visit-schedules?${visitParams}` },
    { label: '현재 미수금', value: receivableBalance == null ? '조회 중…' : formatCurrency(receivableBalance), unit: '', note: '약국별 거래와 수금을 반영한 금액', to: '/admin/accounts' },
  ]
  const issues = [
    { label: '연체된 방문 예정', count: overview.overdueVisitCount ?? 0, note: '예정일이 지났지만 완료·취소되지 않은 일정입니다.', to: `/admin/visit-schedules?${overdueParams}` },
    { label: '활성화 조건 미충족 제품', count: overview.notReadyProductCount ?? 0, note: '규격·기본 포장단위·유효 판매가격을 확인해 주세요.', to: '/admin/products?readiness=not-ready&status=active' },
    { label: '현재 유효 판매가격 없는 제품', count: overview.missingProductPriceCount ?? 0, note: '현재 적용되는 판매가격을 등록해야 거래할 수 있습니다.', to: '/admin/products?readiness=missing-price' },
    { label: '매입단가 없는 취급 제품', count: overview.missingSupplierPriceCount ?? 0, note: '매입처의 취급 제품에서 현재 매입단가를 확인해 주세요.', to: '/admin/suppliers' },
    { label: '잠금 상태 사용자', count: overview.lockedUserCount ?? 0, note: '반복 로그인 실패 또는 보안 조치로 잠긴 계정입니다.', to: '/admin/users?status=locked' },
    { label: '예정된 가격 변경', count: (overview.futureProductPriceCount ?? 0) + (overview.futureSupplierPriceCount ?? 0), note: `판매가격 ${count(overview.futureProductPriceCount)}건 · 매입단가 ${count(overview.futureSupplierPriceCount)}건이 적용 예정입니다.`, to: '/admin/products', planned: true },
  ]
  return <section aria-label="운영 현황" className="operational-overview">
    <div className="operational-metrics">{cards.map(card => <Link className="operational-metric" key={card.label} to={card.to}><span>{card.label}</span><strong>{card.value}<small>{card.unit}</small></strong><p>{card.note}</p></Link>)}</div>
    <div className="operational-columns">
      <section className="operational-panel"><header><h2>처리 대기 이슈</h2><p>항목을 누르면 관련 목록으로 이동합니다.</p></header><div>{issues.map(issue => <Link className={`operational-issue${issue.count > 0 && !issue.planned ? ' attention' : ''}`} key={issue.label} to={issue.to}><span aria-hidden="true" className="operational-dot" /><div><h3>{issue.label}</h3><p>{issue.note}</p></div><strong>{count(issue.count)}</strong></Link>)}</div></section>
      <div className="operational-side">
        <section className="operational-panel"><header><h2>담당자별 거래처</h2></header>{!overview.owners?.length ? <p className="operational-empty">등록된 영업 담당자가 없습니다.</p> : <div className="table-scroll"><table><thead><tr><th>담당자</th><th className="numeric">활성 거래처</th><th className="numeric">예정 일정</th></tr></thead><tbody>{overview.owners.map(owner => <tr key={owner.userId}><td><Link to={`/admin/accounts?owner=${encodeURIComponent(owner.userId ?? '')}&status=active`}>{owner.userName}</Link></td><td className="numeric">{count(owner.activeAccountCount)}</td><td className="numeric"><Link aria-label={`${owner.userName} 예정 일정 ${count(owner.scheduledVisitCount)}건`} to={`/admin/visit-schedules?status=scheduled&owner=${encodeURIComponent(owner.userId ?? '')}`}>{count(owner.scheduledVisitCount)}</Link></td></tr>)}</tbody></table></div>}</section>
        <section className="operational-panel"><header><h2>최근 담당자 이관</h2></header>{!overview.recentTransfers?.length ? <p className="operational-empty">최근 이관 기록이 없습니다.</p> : <div>{overview.recentTransfers.map(transfer => <Link className="operational-transfer" key={transfer.transferId} to={`/admin/accounts/${transfer.accountId}?tab=transfer`}><strong>{transfer.accountName}</strong><span>{transfer.fromOwnerName} → {transfer.toOwnerName}</span><time>{formatDateTime(transfer.transferredAt ?? null)}</time></Link>)}</div>}</section>
      </div>
    </div>
  </section>
}
