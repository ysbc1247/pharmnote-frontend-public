import { useEffect, useState } from 'react'
import { NavLink, Outlet } from 'react-router-dom'
import type { Supplier } from '../api/types'
import { useApiQuery } from '../api/useApiQuery'
import { useAuth } from '../auth/authContextState'

const items = [
  { to: '/purchase-requests', label: '출고요청', short: '출고', icon: 'M3 7h13l1 5H4zM16 12h4l1 4h-5z' },
  { to: '/courier', label: '택배요청', short: '택배', icon: 'M3 8l9-4 9 4-9 4-9-4zM3 8v8l9 4 9-4V8' },
  { to: '/supplier-receivables', label: '미수금 관리', short: '미수금', icon: 'M3 7h18v10H3zM3 11h18M16 14h2' },
]

export function SupplierShell() {
  const { logout, session } = useAuth()
  const supplierQuery = useApiQuery<Supplier>(
    session?.user.supplierId
      ? `/api/v1/suppliers/${encodeURIComponent(session.user.supplierId)}`
      : null,
  )
  const [expanded, setExpanded] = useState(() => window.matchMedia?.('(min-width: 1101px)').matches ?? window.innerWidth > 1100)

  useEffect(() => {
    if (!window.matchMedia) return undefined
    const desktop = window.matchMedia('(min-width: 1101px)')
    const followViewport = (event: MediaQueryListEvent) => setExpanded(event.matches)
    desktop.addEventListener('change', followViewport)
    return () => desktop.removeEventListener('change', followViewport)
  }, [])

  if (!session) return null

  return (
    <div className={`supplier-shell ${expanded ? 'expanded' : 'collapsed'}`}>
      <aside className="supplier-nav">
        <div className="supplier-nav-brand">
          {expanded
            ? <img className="supplier-brand-lockup" alt="팜노트 PharmNote" src="/pharmnote-lockup-dark.svg" />
            : <img className="supplier-brand-icon" alt="팜노트" src="/pharmnote-icon.svg" />}
          <button
            aria-label={expanded ? '메뉴 접기' : '메뉴 펼치기'}
            className="supplier-nav-toggle"
            onClick={() => setExpanded((value) => !value)}
            type="button"
          >
            {expanded ? '‹' : '☰'}
          </button>
        </div>
        {expanded && (
          <div className="supplier-nav-identity">
            <strong>{supplierQuery.data?.name ?? session.user.displayName}</strong>
            <span>{supplierIdentityLine(supplierQuery.data, session.tenant.name)}</span>
          </div>
        )}
        <nav aria-label="매입처 메뉴">
          {items.map((item) => (
            <NavLink
              className={({ isActive }) => isActive ? 'active' : ''}
              key={item.to}
              title={item.label}
              to={item.to}
            >
              <svg aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.9" viewBox="0 0 24 24"><path d={item.icon} /></svg>
              {expanded ? <span>{item.label}</span> : <small>{item.short}</small>}
            </NavLink>
          ))}
        </nav>
        <button className="supplier-nav-user" onClick={() => void logout()} title="로그아웃" type="button">
          <span>{session.user.displayName.slice(0, 1)}</span>
          {expanded && <div><strong>{session.user.displayName}</strong><small>매입처 관리자 · 로그아웃</small></div>}
        </button>
      </aside>
      <div className="supplier-workspace"><Outlet /></div>
    </div>
  )
}

function supplierIdentityLine(supplier: Supplier | null, fallback: string) {
  if (!supplier) return fallback
  const address = supplier.address?.trim().split(/\s+/).slice(0, 2).join(' ')
  return [supplier.code, address].filter(Boolean).join(' · ')
}

export function SupplierTopbar({
  back,
  onBack,
  status,
  subtitle,
  title,
}: {
  back?: boolean
  onBack?: () => void
  status?: string
  subtitle?: string
  title: string
}) {
  return (
    <header className="supplier-topbar">
      {back && <button aria-label="뒤로" className="supplier-back" onClick={onBack} type="button">‹</button>}
      <div>
        <div className="supplier-topbar-title">
          <strong>{title}</strong>
          {status && <SupplierStatus status={status} />}
        </div>
        {subtitle && <span>{subtitle}</span>}
      </div>
      <div className="supplier-topbar-refresh"><button aria-label="새로고침" onClick={() => window.location.reload()} type="button">↻</button><span>새로고침</span></div>
    </header>
  )
}

export function SupplierStatus({ status }: { status: string }) {
  const presentation = statusPresentation(status)
  return <span className={`supplier-status ${presentation.tone}`}><i />{presentation.label}</span>
}

function statusPresentation(status: string) {
  if (status === 'submitted' || status === 'requested') return { label: '확인 대기', tone: 'wait' }
  if (status === 'supplier_reviewing' || status === 'in_review') return { label: '확인 중', tone: 'checking' }
  if (status === 'returned' || status === 'revision_requested') return { label: '반송 · 담당자 수정 중', tone: 'returned' }
  if (status === 'completed') return { label: '출고완료', tone: 'done' }
  if (status === 'cancelled') return { label: '취소', tone: 'returned' }
  return { label: status, tone: 'neutral' }
}
