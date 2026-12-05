import type { DashboardSummary } from '../api/types'
import type { OperationalOverviewResponse } from '../api/generated'
import { Link } from 'react-router-dom'
import { useApiQuery } from '../api/useApiQuery'
import { useAuth } from '../auth/authContextState'
import { MetricCard } from '../shared/MetricCard'
import { PageHeader } from '../shared/PageHeader'
import { QueryState } from '../shared/QueryState'
import { formatCurrency, formatNumber } from '../shared/format'
import { OperationalOverview } from './OperationalOverview'

export function DashboardPage() {
  const { session, hasRole } = useAuth()
  const isAdmin = hasRole('admin')
  const query = useApiQuery<DashboardSummary>('/api/v1/dashboard/summary')
  const overviewQuery = useApiQuery<OperationalOverviewResponse>(isAdmin ? '/api/v1/dashboard/operational-overview' : null)
  const summary = query.data

  return (
    <main className="page">
      <PageHeader
        eyebrow="운영 현황"
        title="대시보드"
        description="기준 정보, 방문 일정과 거래 현황을 한눈에 확인합니다."
        actions={
          <button className="secondary-button" onClick={() => void Promise.all([query.reload(), overviewQuery.reload()])} type="button">
            새로고침
          </button>
        }
      />
      {isAdmin && <><QueryState correlationId={overviewQuery.correlationId} error={overviewQuery.error} loading={overviewQuery.loading} onRetry={() => void overviewQuery.reload()} />{overviewQuery.data && <OperationalOverview overview={overviewQuery.data} receivableBalance={summary?.receivableBalance} />}</>}
      <QueryState
        correlationId={query.correlationId}
        error={query.error}
        loading={query.loading}
        onRetry={() => void query.reload()}
      />
      {summary && (
        <>
          {isAdmin && <h2 className="dashboard-section-title">매출·재고·수금 현황</h2>}
          <section className="metric-grid">
            <MetricCard
              label="현재 미수금"
              note="음수는 약국 예수금입니다."
              tone="accent"
              value={formatCurrency(summary.receivableBalance)}
            />
            <MetricCard
              label="누적 실매출"
              note="반품과 취소를 반영한 금액"
              value={formatCurrency(summary.salesTotal)}
            />
            <MetricCard
              label={isAdmin ? '재고 평가액' : '차량 재고'}
              note={`${formatNumber(summary.inventoryQuantity)}개 가용 수량`}
              value={isAdmin
                ? nullableCurrency(summary.inventoryValue)
                : `${formatNumber(summary.inventoryQuantity)}개`}
            />
            <MetricCard
              label="후속 처리"
              note={`택배 대기 ${formatNumber(summary.pendingCourierCount)}건`}
              tone={summary.openOrderCount > 0 ? 'warning' : 'default'}
              value={`${formatNumber(summary.openOrderCount)}건`}
            />
          </section>
          <section className="dashboard-grid">
            <article className="panel operational-focus">
              <div className="panel-heading">
                <div>
                  <p className="eyebrow">오늘의 우선 업무</p>
                  <h2>먼저 확인할 업무</h2>
                </div>
              </div>
              <div className="focus-list">
                <FocusRow
                  count={summary.openOrderCount}
                  label="부분 판매·품절 후속 요청"
                  note="재방문 또는 택배 처리 방법을 정해 주세요."
                />
                <FocusRow
                  count={summary.pendingCourierCount}
                  label="택배 출고 대기"
                  note="매입처 출고 완료 여부를 확인해 주세요."
                />
                <FocusRow
                  count={summary.receivableBalance > 0 ? 1 : 0}
                  label="미수금 모니터링"
                  note="약국별 미수금과 신용 한도를 확인해 주세요."
                />
              </div>
            </article>
            <article className="panel balance-panel">
              <p className="eyebrow">조회 범위</p>
              <h2>{session?.user.displayName}님의 범위</h2>
              <p>
                {isAdmin
                  ? '모든 약국의 거래와 재고를 합산했습니다.'
                  : '담당 약국과 내 차량 재고만 합산했습니다.'}
              </p>
              {isAdmin && (
                <div className="balance-line">
                  <span>누적 순매입</span>
                  <strong>{nullableCurrency(summary.purchaseTotal)}</strong>
                </div>
              )}
              <div className="balance-line">
                <span>재고 수량</span>
                <strong>{formatNumber(summary.inventoryQuantity)}개</strong>
              </div>
            </article>
          </section>
          <section className="workspace-shortcuts" aria-label="빠른 업무">
            <ShortcutLink label="방문 일정" note="다음 방문을 등록하고 완료·취소를 기록합니다." to="/admin/visit-schedules" />
            <ShortcutLink label="약국 관리" note="담당자, 미수금, 맞춤 상품을 확인합니다." to="/admin/accounts" />
            <ShortcutLink label="재고 운영" note="위치별 잔량과 변동 이력을 조회합니다." to="/inventory" />
            <ShortcutLink label="택배 요청" note="출고 대기와 배송 명세를 관리합니다." to="/courier" />
          </section>
        </>
      )}
    </main>
  )
}

function ShortcutLink({ label, note, to }: { label: string; note: string; to: string }) {
  return (
    <Link className="workspace-shortcut" to={to}>
      <span>바로가기</span>
      <strong>{label}</strong>
      <p>{note}</p>
      <b aria-hidden="true">→</b>
    </Link>
  )
}

function nullableCurrency(value: number | null) {
  return value == null ? '조회할 수 없음' : formatCurrency(value)
}

function FocusRow({
  count,
  label,
  note,
}: {
  count: number
  label: string
  note: string
}) {
  return (
    <div className="focus-row">
      <strong>{formatNumber(count)}</strong>
      <div>
        <h3>{label}</h3>
        <p>{note}</p>
      </div>
    </div>
  )
}
