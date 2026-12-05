import { useEffect, useState } from 'react'
import { Link, Outlet, useLocation } from 'react-router-dom'
import type { Role } from '../api/types'
import { useAuth } from '../auth/authContextState'
import { AppIcon, type AppIconName } from '../shared/AppIcon'
import { SupplierShell } from '../supplier/SupplierShell'

interface NavigationItem {
  to: string
  label: string
  shortLabel: string
  roles: Role[]
  icon: AppIconName
  section: 'overview' | 'master' | 'operations' | 'control'
}

const navigation: NavigationItem[] = [
  { to: '/dashboard', label: '운영 대시보드', shortLabel: '홈', roles: ['admin', 'sales_rep'], icon: 'dashboard', section: 'overview' },
  { to: '/admin/users', label: '사용자 및 권한', shortLabel: '사', roles: ['admin'], icon: 'users', section: 'master' },
  { to: '/admin/accounts', label: '거래처 관리', shortLabel: '거래', roles: ['admin', 'sales_rep'], icon: 'accounts', section: 'master' },
  { to: '/admin/products', label: '제품 관리', shortLabel: '제품', roles: ['admin', 'sales_rep'], icon: 'box', section: 'master' },
  { to: '/admin/suppliers', label: '매입처 관리', shortLabel: '매입', roles: ['admin', 'sales_rep', 'supplier'], icon: 'suppliers', section: 'master' },
  { to: '/admin/visit-schedules', label: '방문 일정', shortLabel: '방', roles: ['admin', 'sales_rep'], icon: 'calendar', section: 'operations' },
  { to: '/inventory', label: '재고 운영', shortLabel: '재', roles: ['admin', 'sales_rep'], icon: 'inventory', section: 'operations' },
  { to: '/operations', label: '입고·공급·반품', shortLabel: '운', roles: ['admin'], icon: 'truck', section: 'operations' },
  { to: '/transactions/internal-receivables', label: '내부미수금', shortLabel: '내', roles: ['admin'], icon: 'sales', section: 'operations' },
  { to: '/transactions', label: '판매·수금', shortLabel: '거래', roles: ['admin', 'sales_rep'], icon: 'sales', section: 'operations' },
  { to: '/purchase-requests', label: '출고 요청', shortLabel: '출', roles: ['admin', 'supplier'], icon: 'box', section: 'operations' },
  { to: '/courier', label: '택배 요청', shortLabel: '택', roles: ['admin', 'sales_rep', 'supplier'], icon: 'truck', section: 'operations' },
  { to: '/reports', label: '월간 보고서', shortLabel: '보', roles: ['admin', 'sales_rep'], icon: 'reports', section: 'control' },
  { to: '/audit', label: '감사 이력', shortLabel: '감', roles: ['admin'], icon: 'audit', section: 'control' },
]

const sections = [
  { id: 'overview', label: '운영 개요' },
  { id: 'master', label: '기준 정보' },
  { id: 'operations', label: '업무 운영' },
  { id: 'control', label: '보고 및 통제' },
] as const

export function AppShell() {
  const { logout, session } = useAuth()
  const location = useLocation()
  const catalogBulkMode = isCatalogBulkMode(location.pathname, location.search)
  const [sidebarOpen, setSidebarOpen] = useState(() => !catalogBulkMode)

  useEffect(() => {
    setSidebarOpen(!catalogBulkMode)
  }, [catalogBulkMode])

  if (!session) {
    return null
  }
  const userRoles = session.user.roles ?? [session.user.role]
  if (userRoles.includes('supplier') && !userRoles.includes('admin') && !userRoles.includes('sales_rep')) {
    return <SupplierShell />
  }
  const availableNavigation = navigation.filter((item) =>
    item.roles.some((role) => userRoles.includes(role)),
  )
  const currentNavigation = availableNavigation
    .filter((item) => location.pathname === item.to || location.pathname.startsWith(`${item.to}/`))
    .sort((left, right) => right.to.length - left.to.length)[0]

  return (
    <div className={`app-shell ${sidebarOpen ? 'sidebar-open' : 'sidebar-collapsed'} ${userRoles.includes('admin') ? 'role-admin' : userRoles.includes('sales_rep') ? 'role-sales-rep' : ''}`}>
      <aside aria-hidden={!sidebarOpen} className="sidebar" id="app-sidebar">
        <div className="sidebar-brand">
          <img className="sidebar-brand-lockup" alt="팜노트 PharmNote" src="/pharmnote-lockup-dark.svg" />
          <img className="sidebar-brand-icon" alt="" aria-hidden="true" src="/pharmnote-icon.svg" />
        </div>
        <nav aria-label="주요 메뉴">
          {sections.map((section) => {
            const items = availableNavigation.filter((item) => item.section === section.id)
            if (items.length === 0) return null
            return (
              <div className="nav-section" key={section.id}>
                <p>{section.label}</p>
                {items.map((item) => (
                  <Link
                    aria-current={currentNavigation?.to === item.to ? 'page' : undefined}
                    className={currentNavigation?.to === item.to ? 'nav-link active' : 'nav-link'}
                    key={item.to}
                    title={item.label}
                    to={item.to}
                  >
                    <span aria-hidden="true">
                      <AppIcon name={item.icon} />
                      <b>{item.shortLabel}</b>
                    </span>
                    {item.label}
                  </Link>
                ))}
              </div>
            )
          })}
        </nav>
        <div className="sidebar-user">
          <div className="avatar">{session.user.displayName.slice(0, 1)}</div>
          <div>
            <strong>{session.user.displayName}</strong>
            <span>{userRoles.map(roleLabel).join(' · ')}</span>
          </div>
          <button aria-label="로그아웃" onClick={() => void logout()} title="로그아웃" type="button">
            <AppIcon name="logout" />
          </button>
        </div>
      </aside>
      <div className="workspace">
        <header className="topbar">
          <div className="topbar-leading">
            <button aria-controls="app-sidebar" aria-expanded={sidebarOpen} aria-label={sidebarOpen ? '왼쪽 메뉴 닫기' : '왼쪽 메뉴 열기'} className="workspace-sidebar-toggle" onClick={() => setSidebarOpen((open) => !open)} type="button"><span aria-hidden="true">☰</span><span>{sidebarOpen ? '메뉴 닫기' : '메뉴 열기'}</span></button>
            <div className="topbar-route">
              <span className="status-dot" />
              <span>{session.tenant.name}</span>
              <span className="topbar-divider" aria-hidden="true" />
              <strong>{currentNavigation?.label ?? '관리 워크스페이스'}</strong>
            </div>
          </div>
          <div className="topbar-context"><span className="workspace-role-label">{userRoles.map(roleLabel).join(' · ')}</span>
            <span>운영 시간대</span>
            <strong>{session.tenant.timezone}</strong>
          </div>
        </header>
        <Outlet />
      </div>
    </div>
  )
}

function isCatalogBulkMode(pathname: string, search: string) {
  const catalogPath = pathname === '/catalog' || pathname === '/admin/products'
  return catalogPath && new URLSearchParams(search).get('view') === 'bulk'
}

function roleLabel(role: Role) {
  if (role === 'admin') return '관리자'
  if (role === 'sales_rep') return '영업 담당자'
  return '매입처 담당자'
}
