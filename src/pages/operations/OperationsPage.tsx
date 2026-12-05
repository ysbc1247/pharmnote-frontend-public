import { useState } from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth } from '../../auth/authContextState'
import { PageHeader } from '../../shared/PageHeader'
import { BackordersPanel } from './BackordersPanel'
import { InternalSuppliesPanel } from './InternalSuppliesPanel'
import { ReturnInspectionsPanel } from './ReturnInspectionsPanel'
import { WarehousePurchasesPanel } from './WarehousePurchasesPanel'

type OperationsTab = 'purchases' | 'supplies' | 'returns' | 'backorders'

export function OperationsPage() {
  const { hasRole } = useAuth()
  const [tab, setTab] = useState<OperationsTab>('purchases')

  if (!hasRole('admin')) return <Navigate replace to="/dashboard" />

  return (
    <main className="page">
      <PageHeader
        eyebrow="운영 실행"
        title="입고·공급·반품"
        description="창고 입고와 차량 공급을 확정하고, 반품 판정과 미출고 후속 업무를 마무리합니다."
      />
      <div className="tab-bar operations-tabs" role="tablist" aria-label="운영 업무 선택">
        <Tab active={tab === 'purchases'} label="창고 입고" onClick={() => setTab('purchases')} />
        <Tab active={tab === 'supplies'} label="차량 공급" onClick={() => setTab('supplies')} />
        <Tab active={tab === 'returns'} label="반품 판정" onClick={() => setTab('returns')} />
        <Tab active={tab === 'backorders'} label="미출고 후속" onClick={() => setTab('backorders')} />
      </div>
      {tab === 'purchases' && <WarehousePurchasesPanel />}
      {tab === 'supplies' && <InternalSuppliesPanel />}
      {tab === 'returns' && <ReturnInspectionsPanel />}
      {tab === 'backorders' && <BackordersPanel />}
    </main>
  )
}

function Tab({ active, label, onClick }: { active: boolean; label: string; onClick: () => void }) {
  return <button aria-selected={active} className={active ? 'active' : ''} onClick={onClick} role="tab" type="button">{label}</button>
}
