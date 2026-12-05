import type { AuthSession } from '../api/types'

export const SESSION_KEY = 'pharmnote.web.session'
export const PERSISTENT_SESSION_KEY = 'pharmnote.web.persistent-session'

export interface StoredSession {
  tenantSubdomain: string
  session: AuthSession
  accessTokenExpiresAt: number
  persistent?: boolean
  sessionKey?: string
}

export function readStoredSession(): StoredSession | null {
  const persistentValue = window.localStorage.getItem(PERSISTENT_SESSION_KEY)
  // An adopted shared login replaces this tab's previous private login.
  if (persistentValue) window.sessionStorage.removeItem(SESSION_KEY)
  const value = persistentValue ?? window.sessionStorage.getItem(SESSION_KEY)
  if (!value) {
    return null
  }
  try {
    return JSON.parse(value) as StoredSession
  } catch {
    clearStoredSession()
    return null
  }
}

export function writeStoredSession(session: StoredSession) {
  const storage = session.persistent ? window.localStorage : window.sessionStorage
  const key = session.persistent ? PERSISTENT_SESSION_KEY : SESSION_KEY
  storage.setItem(key, JSON.stringify(session))
  if (session.persistent) window.sessionStorage.removeItem(SESSION_KEY)
  else window.localStorage.removeItem(PERSISTENT_SESSION_KEY)
}

export function sameStoredSession(left: StoredSession | null, right: StoredSession | null) {
  if (!left || !right) return left === right
  return left.tenantSubdomain === right.tenantSubdomain
    && left.session.user.id === right.session.user.id
    && left.session.accessToken === right.session.accessToken
    && left.session.refreshToken === right.session.refreshToken
    && left.accessTokenExpiresAt === right.accessTokenExpiresAt
    && Boolean(left.persistent) === Boolean(right.persistent)
}

export function clearStoredSession() {
  window.sessionStorage.removeItem(SESSION_KEY)
  window.localStorage.removeItem(PERSISTENT_SESSION_KEY)
}
