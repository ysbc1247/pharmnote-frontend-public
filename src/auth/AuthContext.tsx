import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PropsWithChildren,
} from 'react'
import { api } from '../api/client'
import type { AuthContextValue } from './authContextState'
import { AuthContext } from './authContextState'
import {
  clearStoredSession,
  PERSISTENT_SESSION_KEY,
  readStoredSession,
  sameStoredSession,
  SESSION_KEY,
  writeStoredSession,
  type StoredSession,
} from './sessionStorage'
import { requestSessionRefresh, finishSessionRefresh, sameSessionFamily, withSessionLock } from './sessionCoordination'

export function AuthProvider({ children }: PropsWithChildren) {
  const [stored, setStored] = useState(readStoredSession)
  const storedRef = useRef(stored)
  const sessionGeneration = useRef(0)
  const signingOut = useRef<StoredSession | null>(null)

  useEffect(() => () => { sessionGeneration.current += 1 }, [])

  const adoptSession = useCallback((value: StoredSession | null) => {
    if (sameStoredSession(storedRef.current, value)) return
    sessionGeneration.current += 1
    storedRef.current = value
    setStored(value)
  }, [])

  useEffect(() => {
    const synchronize = () => {
      const latest = readStoredSession()
      if (signingOut.current) return
      adoptSession(latest)
    }
    const onStorage = (event: StorageEvent) => {
      if (event.key === null
        || (event.storageArea === window.localStorage && event.key === PERSISTENT_SESSION_KEY)
        || (event.storageArea === window.sessionStorage && event.key === SESSION_KEY)) synchronize()
    }
    window.addEventListener('storage', onStorage)
    window.addEventListener('focus', synchronize)
    document.addEventListener('visibilitychange', synchronize)
    return () => {
      window.removeEventListener('storage', onStorage)
      window.removeEventListener('focus', synchronize)
      document.removeEventListener('visibilitychange', synchronize)
    }
  }, [adoptSession])

  const storeSession = useCallback((tenantSubdomain: string, session: Awaited<ReturnType<typeof api.login>>['data'], persistent = false) => {
    const value = {
      tenantSubdomain,
      session,
      accessTokenExpiresAt: expiresAt(session.expiresInSeconds),
      persistent,
      sessionKey: crypto.randomUUID(),
    }
    writeStoredSession(value)
    signingOut.current = null
    adoptSession(value)
    return session
  }, [adoptSession])

  const finishLogin = useCallback((generation: number, previous: StoredSession | null, tenant: string, session: Awaited<ReturnType<typeof api.login>>['data'], remember = false) => withSessionLock(() => {
    if (generation !== sessionGeneration.current) throw new Error('로그인 요청이 변경되었습니다. 다시 시도해 주세요.')
    const latest = readStoredSession()
    if (!sameStoredSession(previous, latest)) {
      adoptSession(latest)
      throw new Error('다른 창에서 로그인이 변경되었습니다. 다시 시도해 주세요.')
    }
    return storeSession(tenant, session, remember)
  }), [adoptSession, storeSession])

  const login = useCallback(
    async (tenantSubdomain: string, loginId: string, password: string, remember = false) => {
      const generation = ++sessionGeneration.current
      const previous = signingOut.current ? null : readStoredSession()
      const normalizedTenant = tenantSubdomain.trim().toLowerCase()
      const response = await api.login(normalizedTenant, loginId.trim(), password)
      return finishLogin(generation, previous, normalizedTenant, response.data, remember)
    },
    [finishLogin],
  )

  const prototypeAdminLogin = useCallback(
    async (tenantSubdomain: string) => {
      const generation = ++sessionGeneration.current
      const previous = signingOut.current ? null : readStoredSession()
      const normalizedTenant = tenantSubdomain.trim().toLowerCase()
      const response = await api.prototypeAdminLogin(normalizedTenant)
      return finishLogin(generation, previous, normalizedTenant, response.data)
    },
    [finishLogin],
  )

  const logout = useCallback(async () => {
    sessionGeneration.current += 1
    const current = storedRef.current
    signingOut.current = current
    adoptSession(null)
    const clearCurrent = async () => {
      const latest = readStoredSession()
      if (await sameSessionFamily(current, latest)) clearStoredSession()
      else if (latest) adoptSession(latest)
      signingOut.current = null
    }
    // Clear this tab immediately; serialize shared storage against an in-flight refresh.
    const cleared = withSessionLock(clearCurrent).catch(clearCurrent)
    if (current) {
      try {
        await api.logout(
          current.tenantSubdomain,
          current.session.refreshToken,
        )
      } catch {
        // Local credentials are cleared even if server revocation is unavailable.
      }
    }
    await cleared
  }, [adoptSession])

  useEffect(() => {
    if (!stored) return
    const generation = sessionGeneration.current
    let cancelled = false
    const delay = Math.max(
      0,
      stored.accessTokenExpiresAt - Date.now() - REFRESH_LEAD_TIME_MS,
    )
    const timeout = window.setTimeout(() => {
      const active = () => !cancelled && generation === sessionGeneration.current
      const reconcile = () => {
        const latest = readStoredSession()
        if (sameStoredSession(stored, latest)) return true
        adoptSession(latest)
        return false
      }
      void withSessionLock(async () => {
        if (!active() || !reconcile()) return
        try {
          const { sessionKey, response } = await requestSessionRefresh(
            stored,
            () => active() && sameStoredSession(stored, readStoredSession()),
            () => api.refresh(stored.tenantSubdomain, stored.session.refreshToken),
          )
          const refreshed = {
            tenantSubdomain: stored.tenantSubdomain,
            session: response.data,
            accessTokenExpiresAt: expiresAt(response.data.expiresInSeconds),
            persistent: stored.persistent,
            sessionKey,
          }
          await finishSessionRefresh(refreshed)
          if (!active() || !reconcile()) return
          writeStoredSession(refreshed)
          adoptSession(refreshed)
        } catch {
          if (!active() || !reconcile()) return
          clearStoredSession()
          adoptSession(null)
        }
      }).catch(() => {
        if (!active() || !reconcile()) return
        clearStoredSession()
        adoptSession(null)
      })
    }, delay)
    return () => { cancelled = true; window.clearTimeout(timeout) }
  }, [adoptSession, stored])

  const value = useMemo<AuthContextValue>(() => ({
    session: stored?.session ?? null,
    tenantSubdomain: stored?.tenantSubdomain ?? null,
    requestContext: stored
      ? {
          tenantSubdomain: stored.tenantSubdomain,
          accessToken: stored.session.accessToken,
        }
      : null,
    login,
    prototypeAdminLogin,
    logout,
    hasRole: (...roles) =>
      stored
        ? (stored.session.user.roles ?? [stored.session.user.role])
            .some((role) => roles.includes(role))
        : false,
  }), [login, logout, prototypeAdminLogin, stored])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

function expiresAt(expiresInSeconds: number) {
  return Date.now() + expiresInSeconds * 1000
}

const REFRESH_LEAD_TIME_MS = 60_000
