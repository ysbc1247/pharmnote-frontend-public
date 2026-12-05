import { AuditHistoryPanel } from '../shared/AuditHistoryPanel'
import { PageHeader } from '../shared/PageHeader'

export function AuditPage() {
  return <main className="page">
    <PageHeader eyebrow="시스템" title="감사 이력" description="누가 언제 중요한 업무를 처리했는지 확인합니다." />
    <section className="panel">
      <AuditHistoryPanel endpoint="/api/v1/audit-events" description="선택한 기간에 현재 권한으로 조회할 수 있는 업무 변경 내역입니다." />
    </section>
  </main>
}
