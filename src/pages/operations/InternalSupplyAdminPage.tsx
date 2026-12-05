import { Link, Navigate } from 'react-router-dom'
import { useAuth } from '../../auth/authContextState'
import { PageHeader } from '../../shared/PageHeader'
import { InternalSuppliesPanel } from './InternalSuppliesPanel'

export function InternalSupplyAdminPage() {
  const { hasRole } = useAuth()

  if (!hasRole('admin')) return <Navigate replace to="/dashboard" />

  return (
    <main className="page internal-supply-admin-page" data-screen="ADM-ISH-001">
      <PageHeader
        eyebrow="중앙창고 내부 공급"
        title="출고 요청"
        description="담당자가 중앙창고에서 차량으로 가져가는 출고 요청과 완료 이력을 관리합니다."
      />
      <nav aria-label="출고 요청 구분" className="internal-supply-route-tabs" role="tablist">
        <Link aria-selected="true" className="active" role="tab" to="/purchase-requests/internal-supplies">중앙창고 출고</Link>
        <Link aria-selected="false" role="tab" to="/purchase-requests/suppliers">매입처 출고요청</Link>
      </nav>
      <InternalSuppliesPanel />
    </main>
  )
}
