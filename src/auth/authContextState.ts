import { createContext, useContext } from 'react'
import type { RequestContext } from '../api/client'
import type { AuthSession, Role } from '../api/types'

export interface AuthContextValue {
  session: AuthSession | null
  tenantSubdomain: string | null
  requestContext: RequestContext | null
  login: (
    tenantSubdomain: string,
    loginId: string,
    password: string,
    remember?: boolean,
  ) => Promise<AuthSession>
  prototypeAdminLogin: (tenantSubdomain: string) => Promise<AuthSession>
  logout: () => Promise<void>
  hasRole: (...roles: Role[]) => boolean
}

export const AuthContext = createContext<AuthContextValue | null>(null)

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider')
  }
  return context
}
