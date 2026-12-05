import { useCallback, useEffect, useRef, useState, type PropsWithChildren } from 'react'
import { api } from '../api/client'
import type { AuthSession } from '../api/types'
import { AuthContext, type AuthContextValue } from './authContextState'
import './masterkey.css'

// The fragment is removed before rendering or requesting any business data.
// A shared promise consumes the one-time code only once under React StrictMode.
let exchange: Promise<AuthSession> | undefined
function consumeMasterkeyHandoff(): Promise<AuthSession> {
  if (exchange) return exchange
  const params = new URLSearchParams(window.location.hash.slice(1))
  const tenantSubdomain = params.get('tenant') ?? ''
  const token = params.get('token') ?? ''
  window.history.replaceState(null, '', window.location.pathname)
  exchange = !tenantSubdomain || !token
    ? Promise.reject(new Error('접속 링크가 만료되었습니다. 앱에서 업무 화면을 다시 열어 주세요.'))
    : api.post<AuthSession, { token: string }>('/api/v1/auth/masterkey-handoff/exchange', { tenantSubdomain }, { token })
      .then(({ data }) => {
        if (!data.impersonation || data.masterkeyEnabled || data.tenant.subdomain !== tenantSubdomain) throw new Error('관리자 접속을 확인할 수 없습니다.')
        return data
      })
  return exchange
}

export function MasterkeyWebRoot({ children }: PropsWithChildren) {
  const [session, setSession] = useState<AuthSession | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const generation = useRef(0)
  const current = useRef<AuthSession | null>(null)
  const install = useCallback((value: AuthSession | null) => { current.current = value; setSession(value) }, [])
  useEffect(() => {
    let active = true
    const version = generation.current
    void consumeMasterkeyHandoff().then((value) => { if (active && version === generation.current) install(value) })
      .catch(() => { if (active) setError('접속 링크가 만료되었거나 사용할 수 없습니다. 앱에서 다시 연결해 주세요.') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [install])
  const logout = useCallback(async () => {
    generation.current += 1
    const value = current.current
    install(null)
    setError('관리자 접속을 종료했습니다. 앱으로 돌아가 다른 계정을 선택할 수 있습니다.')
    if (value) await api.logout(value.tenant.subdomain, value.refreshToken).catch(() => undefined)
  }, [install])
  useEffect(() => {
    if (!session?.impersonation) return
    let active = true
    const version = generation.current
    const expiry = window.setTimeout(() => { void logout() }, Math.max(0, Date.parse(session.impersonation.expiresAt) - Date.now()))
    const needsRefresh = Date.now() + session.expiresInSeconds * 1000 < Date.parse(session.impersonation.expiresAt) - 2000
    const refresh = needsRefresh ? window.setTimeout(async () => {
      try {
        const response = await api.refresh(session.tenant.subdomain, session.refreshToken)
        if (active && version === generation.current) install(response.data)
        else await api.logout(session.tenant.subdomain, response.data.refreshToken).catch(() => undefined)
      } catch { if (active && version === generation.current) void logout() }
    }, Math.max(1000, (session.expiresInSeconds - 60) * 1000)) : undefined
    return () => { active = false; window.clearTimeout(expiry); if (refresh !== undefined) window.clearTimeout(refresh) }
  }, [session, install, logout])
  if (loading) return <main className="masterkey-web-message" aria-busy="true"><p>선택한 업무 공간으로 연결하고 있습니다…</p></main>
  if (!session) return <main className="masterkey-web-message"><h1>관리자 접속</h1><p role="status">{error}</p><p>이 탭을 닫고 PharmNote 앱으로 돌아가 주세요.</p></main>
  const unavailable = async (): Promise<AuthSession> => { throw new Error('계정 변경은 PharmNote 앱에서 해 주세요.') }
  const value: AuthContextValue = {
    session, tenantSubdomain: session.tenant.subdomain,
    requestContext: { tenantSubdomain: session.tenant.subdomain, accessToken: session.accessToken },
    login: unavailable, prototypeAdminLogin: unavailable, logout,
    hasRole: (...roles) => (session.user.roles ?? [session.user.role]).some((role) => roles.includes(role)),
  }
  return <AuthContext.Provider value={value}>
    <div className="masterkey-web-banner" role="status"><div><span>관리자 접속 중 · {session.tenant.name}</span><strong>{session.user.displayName}</strong></div><button type="button" onClick={() => void logout()}>접속 종료</button></div>
    <div key={`${session.tenant.id}:${session.user.id}`} className="masterkey-web-content">{children}</div>
  </AuthContext.Provider>
}
