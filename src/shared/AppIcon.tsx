import type { SVGProps } from 'react'

export type AppIconName =
  | 'accounts'
  | 'audit'
  | 'box'
  | 'calendar'
  | 'dashboard'
  | 'inventory'
  | 'logout'
  | 'reports'
  | 'sales'
  | 'suppliers'
  | 'truck'
  | 'users'

interface AppIconProps extends SVGProps<SVGSVGElement> {
  name: AppIconName
}

export function AppIcon({ name, ...props }: AppIconProps) {
  return (
    <svg
      aria-hidden="true"
      fill="none"
      viewBox="0 0 24 24"
      {...props}
    >
      <path
        d={paths[name]}
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.8"
      />
    </svg>
  )
}

const paths: Record<AppIconName, string> = {
  accounts: 'M4 20V9l8-5 8 5v11M8 20v-6h8v6M3 20h18',
  audit: 'M9 5h10v15H5V5h1m3-2h6v4H9V3Zm1 9 1.5 1.5L15 10m-5 7h5',
  box: 'm4 7 8-4 8 4-8 4-8-4Zm0 0v10l8 4 8-4V7m-8 4v10',
  calendar: 'M5 4h14a1 1 0 0 1 1 1v15H4V5a1 1 0 0 1 1-1Zm3-2v4m8-4v4M4 9h16m-12 4h3m2 0h3m-8 4h3',
  dashboard: 'M4 13h7V4H4v9Zm0 7h7v-4H4v4Zm10 0h6v-9h-6v9Zm0-12h6V4h-6v4Z',
  inventory: 'M4 7h16v13H4V7Zm3-3h10v3H7V4Zm2 8h6',
  logout: 'M10 5H5v14h5m4-4 4-3-4-3m4 3H9',
  reports: 'M5 20V10h4v10m2 0V4h4v16m2 0v-7h3v7M3 20h19',
  sales: 'M4 7h16v12H4V7Zm3-3h10v3H7V4Zm1 8h8m-8 4h5',
  suppliers: 'M3 20h18M5 20V8h9v12m0-8h5v8M8 11h3m-3 4h3m8 0h1',
  truck: 'M3 6h11v11H3V6Zm11 4h4l3 3v4h-7v-7ZM7 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4Zm10 0a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z',
  users: 'M16 20v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2m6.5-10a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM17 11a3 3 0 0 0 0-6m4 15v-2a4 4 0 0 0-3-3.9',
}
