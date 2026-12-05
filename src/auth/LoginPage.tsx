import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { ApiError } from '../api/client'
import type { AuthSession } from '../api/types'
import { useAuth } from './authContextState'
import { EMPTY_RAPID_TAP_STATE, registerRapidTap } from './rapidTap'
import { resolveLoginTenant } from './tenantHostname'
import { isUat } from '../environment'

interface LoginLocationState {
  from?: string
}

export function LoginPage() {
  const { login, prototypeAdminLogin, session } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const tenant = resolveLoginTenant()
  const [loginId, setLoginId] = useState('')
  const [password, setPassword] = useState('')
  const [remember, setRemember] = useState(true)
  const [passwordVisible, setPasswordVisible] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const logoTaps = useRef(EMPTY_RAPID_TAP_STATE)
  const inFlight = useRef(false)
  const mounted = useRef(true)
  const errorRef = useRef<HTMLDivElement>(null)
  const fieldId = useId()

  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])

  useEffect(() => {
    if (error) errorRef.current?.focus()
  }, [error])

  if (session) {
    return <Navigate replace to={homePath(session)} />
  }

  const authenticate = async (request: () => Promise<AuthSession>) => {
    if (inFlight.current) return
    inFlight.current = true
    setSubmitting(true)
    setError(null)
    try {
      const authenticated = await request()
      if (!mounted.current) return
      const state = location.state as LoginLocationState | null
      const fallback = homePath(authenticated)
      navigate(state?.from === '/dashboard' && fallback === '/purchase-requests'
        ? fallback
        : state?.from ?? fallback, { replace: true })
    } catch (caught) {
      if (!mounted.current) return
      setError(
        caught instanceof ApiError
          ? caught.message
          : isUat ? 'UAT 서버에 연결할 수 없습니다. 잠시 후 다시 시도해 주세요.'
            : '서버에 연결할 수 없습니다. 잠시 후 다시 시도해 주세요.',
      )
    } finally {
      inFlight.current = false
      if (mounted.current) setSubmitting(false)
    }
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    void authenticate(() => login(tenant, loginId, password, remember))
  }

  const usePrototypeAdminLogin = () => {
    if (inFlight.current) return
    const result = registerRapidTap(logoTaps.current, Date.now())
    logoTaps.current = result.state
    if (!result.activated) return

    void authenticate(() => prototypeAdminLogin(tenant))
  }

  return (
    <main className="login-page marketing-ui">
      <section className="login-story">
        <button aria-label="관리자 빠른 로그인" className="login-brand development-login-mark" disabled={submitting} onClick={usePrototypeAdminLogin} type="button">
          <img alt="" src="/marketing/pharmnote-icon-small.svg" />
          <span><strong>{isUat ? '팜노트 UAT' : '팜노트'}</strong><small>PHARMNOTE</small></span>
        </button>
        <div className="login-story-copy">
          <p className="login-kicker">위탁판매 업무를 하나로 연결하는 팜노트</p>
          <h1>현장 업무도,<br />매입처 협업도<br />더 쉽게.</h1>
          <p>판매와 매입부터 택배, 재고, 미수금까지 하나로 연결됩니다.<br /><strong>현장 담당자는 쉽게, 관리자는 한눈에.</strong></p>
        </div>
        <div className="login-mobile-copy">
          <h1>오늘의 방문을<br />바로 시작하세요.</h1>
          <p>위탁판매 업무를 하나로 연결하는 팜노트</p>
        </div>
        <div className="login-story-footer">
          <div className="login-proof">
            <span>판매·재고·미수금 연결</span>
            <span>간편한 현장 업무</span>
            <span>택배·출고 간편 협업</span>
          </div>
          <Link className="login-feature-link" to="https://pharm-note.com/features">팜노트 기능 소개 <span aria-hidden="true">→</span></Link>
        </div>
      </section>
      <section className="login-panel">
        <form aria-busy={submitting} className="login-card" onSubmit={submit}>
          <div className="login-form-heading">
            <button aria-label="로그인 폼 관리자 빠른 로그인" className="login-form-brand" disabled={submitting} onClick={usePrototypeAdminLogin} type="button"><img alt="" src="/marketing/pharmnote-icon.svg" /><span><strong>팜노트</strong><small>PHARMNOTE</small></span></button>
            <h2>로그인</h2>
            <p>{isUat ? '등록된 이메일 또는 기존 아이디와 비밀번호를 입력하세요.' : '등록된 이메일과 비밀번호를 입력하세요.'}</p>
          </div>
          <div className="login-credential">
            <label htmlFor={`${fieldId}-email`}>{isUat ? '이메일 또는 아이디' : '이메일'}</label>
            <input
              aria-describedby={error ? `${fieldId}-error` : undefined}
              autoComplete="username"
              disabled={submitting}
              id={`${fieldId}-email`}
              onChange={(event) => { setLoginId(event.target.value); setError(null) }}
              placeholder={isUat ? '이메일 또는 기존 아이디' : 'user@example.invalid'}
              required
              type={isUat ? 'text' : 'email'}
              value={loginId}
            />
          </div>
          <div className="login-credential">
            <label htmlFor={`${fieldId}-password`}>비밀번호</label>
            <div className="login-password-field">
              <input aria-describedby={error ? `${fieldId}-error` : undefined} autoComplete="current-password" disabled={submitting} id={`${fieldId}-password`} onChange={(event) => { setPassword(event.target.value); setError(null) }} placeholder="비밀번호" required type={passwordVisible ? 'text' : 'password'} value={password} />
              <button aria-controls={`${fieldId}-password`} aria-label={passwordVisible ? '비밀번호 숨기기' : '비밀번호 보기'} aria-pressed={passwordVisible} onClick={() => setPasswordVisible((visible) => !visible)} type="button">
                <svg aria-hidden="true" fill="none" height="20" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" viewBox="0 0 24 24" width="20">
                  <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7Z" />
                  <circle cx="12" cy="12" r="3" />
                  {passwordVisible && <path d="m3 3 18 18" />}
                </svg>
              </button>
            </div>
          </div>
          {error && <div className="form-error" id={`${fieldId}-error`} ref={errorRef} role="alert" tabIndex={-1}>{error}</div>}
          <label className="login-remember">
            <input checked={remember} disabled={submitting} onChange={(event) => setRemember(event.target.checked)} type="checkbox" />
            <span aria-hidden="true">{remember ? '✓' : ''}</span>
            로그인 상태 유지
          </label>
          <button className="login-submit" disabled={submitting} type="submit">
            {submitting ? '확인 중…' : <><span className="desktop-login-copy">로그인</span><span className="mobile-login-copy">업무 시작하기</span></>}
          </button>
          <Link className="login-reset" to="https://pharm-note.com/support">비밀번호 재설정</Link>
          <div className="login-public-links">
            <Link to="https://pharm-note.com/privacy">개인정보 처리방침</Link>
            <span>·</span>
            <Link to="https://pharm-note.com/support">고객지원</Link>
            <span className="mobile-feature-separator">·</span>
            <Link className="mobile-feature-link" to="https://pharm-note.com/features">팜노트 기능 소개 →</Link>
          </div>
          <p className="login-tenant-note">본인 소속 조직의 업무 데이터만 조회됩니다.</p>
        </form>
      </section>
    </main>
  )
}

function homePath(session: AuthSession) {
  const roles = session.user.roles ?? [session.user.role]
  return roles.includes('supplier') ? '/purchase-requests' : '/dashboard'
}
