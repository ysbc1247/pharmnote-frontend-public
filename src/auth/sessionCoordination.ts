import type { StoredSession } from './sessionStorage'

const AUTH_LOCK = 'pharmnote.web.auth'
const REFRESH_STATE_KEY = 'pharmnote.web.refresh-coordination'
interface RefreshState { tokenHash: string | null; expiresAt: number }
type RefreshStates = Record<string, RefreshState>

/** Every auth storage commit and the complete rotating refresh use this lock. */
export function withSessionLock<T>(operation: () => Promise<T> | T): Promise<T> {
  if (!navigator.locks) {
    return Promise.reject(new Error('현재 브라우저에서 안전하게 로그인할 수 없습니다. 최신 브라우저를 사용해 주세요.'))
  }
  return navigator.locks.request(AUTH_LOCK, operation)
}

async function tokenHash(token: string) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

function readStates(): RefreshStates {
  const value = window.localStorage.getItem(REFRESH_STATE_KEY)
  const states = value ? JSON.parse(value) as RefreshStates : {}
  return Object.fromEntries(Object.entries(states).filter(([, state]) => state.expiresAt > Date.now()))
}

/** Called inside AUTH_LOCK. A duplicated private tab must not reuse a consumed token. */
export async function requestSessionRefresh<T>(stored: StoredSession, isCurrent: () => boolean, send: () => Promise<T>) {
  const hash = await tokenHash(stored.session.refreshToken)
  const sessionKey = stored.sessionKey ?? hash
  const states = readStates()
  const previous = states[sessionKey]
  if (previous && previous.tokenHash !== hash) throw new Error('다른 창에서 갱신된 로그인입니다. 다시 로그인해 주세요.')
  if (!isCurrent()) throw new Error('로그인 요청이 변경되었습니다.')
  states[sessionKey] = { tokenHash: null, expiresAt: Date.parse(stored.session.refreshExpiresAt) }
  // Mark consumed before sending: an uncertain network failure is not safe to replay.
  window.localStorage.setItem(REFRESH_STATE_KEY, JSON.stringify(states))
  // No asynchronous gap between consuming the marker and starting the request.
  const response = await send()
  return { sessionKey, response }
}

export async function sameSessionFamily(left: StoredSession | null, right: StoredSession | null) {
  if (!left || !right) return left === right
  if (left.tenantSubdomain !== right.tenantSubdomain || left.session.user.id !== right.session.user.id) return false
  if (left.session.refreshToken === right.session.refreshToken) return true
  if (!right.sessionKey) return false
  // Legacy sessions acquire the hash of their original token as the stable key.
  return (left.sessionKey ?? await tokenHash(left.session.refreshToken)) === right.sessionKey
}

export async function finishSessionRefresh(stored: StoredSession & { sessionKey: string }) {
  const hash = await tokenHash(stored.session.refreshToken)
  const states = readStates()
  states[stored.sessionKey] = { tokenHash: hash, expiresAt: Date.parse(stored.session.refreshExpiresAt) }
  window.localStorage.setItem(REFRESH_STATE_KEY, JSON.stringify(states))
}
