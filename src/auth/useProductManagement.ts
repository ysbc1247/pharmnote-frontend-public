import { useEffect } from 'react'
import { useApiQuery } from '../api/useApiQuery'
import { useAuth } from './authContextState'
import type { ProductManagementCapabilities } from './productManagementApi'

/** Refresh the server projection without rotating shared refresh tokens. */
export function useProductManagement() {
  const { hasRole, requestContext } = useAuth()
  const eligible = hasRole('admin', 'sales_rep')
  const query = useApiQuery<ProductManagementCapabilities>(eligible ? '/api/v1/users/me/capabilities' : null)
  const { reload } = query
  useEffect(() => {
    if (!eligible) return
    const refresh = () => { if (document.visibilityState === 'visible') void reload() }
    const denied = (event: Event) => {
      if ((event as CustomEvent).detail === requestContext) void reload()
    }
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener('pharmnote:permission-denied', denied)
    const interval = window.setInterval(refresh, 30_000)
    return () => {
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', refresh)
      window.removeEventListener('pharmnote:permission-denied', denied)
      window.clearInterval(interval)
    }
  }, [eligible, reload, requestContext])
  return { ...query, canManageProducts: hasRole('admin') || (!query.error && query.data?.canManageProducts === true) }
}
