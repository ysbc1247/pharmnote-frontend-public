import { useCallback, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api, ApiError } from '../api/client'
import { resolveLoginTenant } from './tenantHostname'

type ActivationState =
  | 'verifying'
  | 'valid'
  | 'submitting'
  | 'success'
  | 'expired'
  | 'already_used'
  | 'revoked'
  | 'cancelled'
  | 'invalid'
  | 'server_error'

interface ActivationAccount {
  emailHint: string
  email: string
  displayName: string
  expiresAt: string | null
}

const commonPasswords = new Set([
  'password', 'password1!', 'password123!', 'qwerty123!', 'qwer1234!', 'admin123!',
  'welcome1!', 'letmein1!', 'changeme1!', 'pharmnote1!',
])

export function AccountActivationPage() {
  const tenant = resolveLoginTenant()
  const [searchParams] = useSearchParams()
  const token = searchParams.get('token')?.trim() ?? ''

  return <ActivationSession key={`${tenant}:${token}`} tenant={tenant} token={token} />
}

function ActivationSession({ tenant, token }: { tenant: string; token: string }) {
  const mobile = useSyncExternalStore(subscribeMobileLayout, mobileLayout, () => false)
  const requestGeneration = useRef(0)
  const [state, setState] = useState<ActivationState>('verifying')
  const [account, setAccount] = useState<ActivationAccount>({ emailHint: '', email: '', displayName: '', expiresAt: null })
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [passwordVisible, setPasswordVisible] = useState(false)
  const [confirmationVisible, setConfirmationVisible] = useState(false)
  const [inlineError, setInlineError] = useState<string | null>(null)

  const validate = useCallback(async () => {
    const generation = ++requestGeneration.current
    setState('verifying')
    setInlineError(null)
    if (!token) {
      setState('invalid')
      return
    }
    try {
      const response = await api.validateActivation(tenant, token)
      if (generation !== requestGeneration.current) return
      const next = activationState(response.data.state)
      const identity = response.data as typeof response.data & { email?: string | null; displayName?: string | null }
      setAccount({
        emailHint: response.data.emailHint ?? '',
        email: identity.email ?? '',
        displayName: identity.displayName ?? '',
        expiresAt: response.data.expiresAt ?? null,
      })
      setState(next)
    } catch {
      if (generation !== requestGeneration.current) return
      setState('server_error')
    }
  }, [tenant, token])

  useEffect(() => {
    void validate()
    return () => { requestGeneration.current += 1 }
  }, [validate])

  const rules = useMemo(() => passwordRules(password, confirmation, account.email), [account.email, confirmation, password])
  const mismatch = confirmation.length > 0 && password !== confirmation
  const ready = rules.every((rule) => rule.ok)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!ready || state === 'submitting') return
    const generation = ++requestGeneration.current
    setState('submitting')
    setInlineError(null)
    try {
      const response = await api.completeActivation(tenant, token, password, confirmation)
      if (generation !== requestGeneration.current) return
      setPassword('')
      setConfirmation('')
      setState(activationState(response.data.state))
    } catch (caught) {
      if (generation !== requestGeneration.current) return
      setPassword('')
      setConfirmation('')
      if (caught instanceof ApiError && caught.code === 'AUTH-012') {
        setInlineError('서버 검증에서 사용할 수 없는 비밀번호로 확인되었습니다. 모든 비밀번호 조건을 확인하고 다시 설정해 주세요.')
        setState('valid')
      } else if (caught instanceof ApiError && caught.code === 'AUTH-013') {
        setInlineError('비밀번호가 일치하지 않습니다. 다시 입력해 주세요.')
        setState('valid')
      } else {
        setState('server_error')
      }
    }
  }

  return (
    <main className="activation-page marketing-ui" data-screen={screenId(state, password, confirmation, inlineError, account.email)}>
      <ActivationStory />
      <section className="activation-panel">
        <div className="activation-card">
          <ActivationBrand />
          {state === 'verifying' && <VerifyingState mobile={mobile} />}
          {(state === 'valid' || state === 'submitting') && (
            <ActivationForm
              account={account}
              confirmation={confirmation}
              confirmationVisible={confirmationVisible}
              disabled={state === 'submitting'}
              inlineError={inlineError}
              mismatch={mismatch}
              mobile={mobile}
              onConfirmationChange={(value) => { setConfirmation(value); setInlineError(null) }}
              onConfirmationVisibility={() => setConfirmationVisible((visible) => !visible)}
              onPasswordChange={(value) => { setPassword(value); setInlineError(null) }}
              onPasswordVisibility={() => setPasswordVisible((visible) => !visible)}
              onSubmit={submit}
              password={password}
              passwordVisible={passwordVisible}
              ready={ready}
              rules={rules}
            />
          )}
          {state !== 'verifying' && state !== 'valid' && state !== 'submitting' && (
            <ActivationStateCard account={account} mobile={mobile} onRetry={() => void validate()} state={state} />
          )}
        </div>
      </section>
    </main>
  )
}

function ActivationStory() {
  return <section className="activation-story"><Link className="login-brand" to="https://pharm-note.com/features"><img alt="" src="/marketing/pharmnote-icon-small.svg" /><span><strong>팜노트</strong><small>PHARMNOTE</small></span></Link><div className="login-story-copy"><p className="login-kicker">위탁판매 업무를 하나로 연결하는 팜노트</p><h1>현장 업무도,<br />매입처 협업도<br />더 쉽게.</h1><p>판매와 매입부터 택배, 재고, 미수금까지 하나로 연결됩니다.<br /><strong>현장 담당자는 쉽게, 관리자는 한눈에.</strong></p></div><div className="login-mobile-copy"><h1>오늘의 방문을<br />바로 시작하세요.</h1><p>위탁판매 업무를 하나로 연결하는 팜노트</p></div><div className="login-story-footer"><div className="login-proof"><span>판매·재고·미수금 연결</span><span>간편한 현장 업무</span><span>택배·출고 간편 협업</span></div><Link className="login-feature-link" to="https://pharm-note.com/features">팜노트 기능 소개 <span aria-hidden="true">→</span></Link></div></section>
}

function ActivationBrand() {
  return <div className="login-form-brand"><img alt="" src="/marketing/pharmnote-icon.svg" /><span><strong>팜노트</strong><small>PHARMNOTE</small></span></div>
}

function VerifyingState({ mobile }: { mobile: boolean }) {
  return <section className="activation-verifying" aria-live="polite" role="status"><h1><span aria-hidden="true" className="activation-spinner" />{mobile ? '링크 확인 중' : '초대 링크를 확인하고 있습니다'}</h1><p>{mobile ? '잠시만 기다려 주세요.' : '잠시만 기다려 주세요. 확인이 끝나면 비밀번호 설정 화면이 표시됩니다.'}</p><div aria-hidden="true"><span /><span />{!mobile && <span />}</div></section>
}

interface Rule { label: string; ok: boolean }

function ActivationForm({ account, password, confirmation, passwordVisible, confirmationVisible, disabled, mismatch, mobile, ready, rules, inlineError, onPasswordChange, onConfirmationChange, onPasswordVisibility, onConfirmationVisibility, onSubmit }: {
  account: ActivationAccount
  password: string
  confirmation: string
  passwordVisible: boolean
  confirmationVisible: boolean
  disabled: boolean
  mismatch: boolean
  mobile: boolean
  ready: boolean
  rules: Rule[]
  inlineError: string | null
  onPasswordChange: (value: string) => void
  onConfirmationChange: (value: string) => void
  onPasswordVisibility: () => void
  onConfirmationVisibility: () => void
  onSubmit: (event: FormEvent) => void
}) {
  const rulesId = useId()
  const mismatchId = useId()
  const alertRef = useRef<HTMLDivElement>(null)
  const unsafe = password.length > 0 && !rules[5].ok
  useEffect(() => { if (inlineError) alertRef.current?.focus() }, [inlineError])

  return (
    <form className="activation-form" onSubmit={onSubmit}>
      <header><h1>{mobile ? '계정 활성화' : '팜노트 계정을 시작합니다'}</h1><p>본인만 사용할 비밀번호를 설정하면 계정 활성화가 완료됩니다.</p></header>
      <div className="activation-account">
        <span>등록 이메일 · 로그인 ID</span>
        <div><strong className="activation-email-full"><ActivationEmail value={account.email || account.emailHint} /></strong><strong className="activation-email-masked"><ActivationEmail value={account.emailHint || account.email} /></strong><em>변경 불가</em></div>
        <small>{!mobile && account.displayName ? `${account.displayName} · ` : ''}{account.expiresAt ? `${formatExpiry(account.expiresAt)}까지${mobile ? '' : ' · 48시간 일회용'}` : '초대 링크는 발송 후 48시간 동안 유효합니다.'}</small>
      </div>
      <PasswordField label="새 비밀번호" value={password} visible={passwordVisible} disabled={disabled} warning={unsafe} invalid={Boolean(inlineError)} describedBy={rulesId} onChange={onPasswordChange} onVisibility={onPasswordVisibility} placeholder={mobile ? '8자 이상' : '8자 이상, 대소문자·숫자·특수문자'} />
      <PasswordField label="비밀번호 확인" value={confirmation} visible={confirmationVisible} disabled={disabled} invalid={mismatch} describedBy={`${rulesId}${mismatch ? ` ${mismatchId}` : ''}`} onChange={onConfirmationChange} onVisibility={onConfirmationVisibility} placeholder={mobile ? '다시 입력' : '같은 비밀번호를 다시 입력'} />
      {mismatch && <p className="activation-field-error" id={mismatchId} role="alert">비밀번호가 일치하지 않습니다.</p>}
      <section className="activation-rules" id={rulesId} aria-live="polite" role="status">
        <strong>비밀번호 조건 {rules.filter((rule) => rule.ok).length} / {rules.length} 충족</strong>
        {rules.map((rule) => <span className={rule.ok ? 'complete' : password ? 'incomplete' : ''} key={rule.label}><i aria-hidden="true">{rule.ok ? '✓' : password ? '!' : ''}</i><span><span>{rule.label}</span><small> · {rule.ok ? '충족' : password ? '미충족' : '입력 전'}</small></span></span>)}
      </section>
      {unsafe && <div className="activation-safe-hint" role="alert">이메일 주소나 흔히 쓰이는 단어가 포함된 비밀번호는 사용할 수 없습니다. 이메일과 관련 없는 단어를 조합해 주세요.</div>}
      {inlineError && <div className="activation-inline-error" ref={alertRef} role="alert" tabIndex={-1}>{inlineError}</div>}
      <button className="activation-submit" disabled={!ready || disabled} type="submit">{disabled && <span aria-hidden="true" className="activation-spinner" />}{disabled ? '계정을 활성화하고 있습니다' : '계정 활성화하기'}</button>
      <Link className="activation-secondary" to="/login">로그인 화면으로 돌아가기</Link>
      <ActivationFooter mobile={mobile} />
    </form>
  )
}

function PasswordField({ label, value, visible, disabled, invalid = false, warning = false, describedBy, placeholder, onChange, onVisibility }: { label: string; value: string; visible: boolean; disabled: boolean; invalid?: boolean; warning?: boolean; describedBy: string; placeholder: string; onChange: (value: string) => void; onVisibility: () => void }) {
  const inputId = useId()
  return <div className={`activation-password-field${warning ? ' warning' : ''}`}><label htmlFor={inputId}>{label}</label><div><input id={inputId} aria-invalid={invalid} aria-describedby={describedBy} autoComplete="new-password" disabled={disabled} maxLength={100} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} type={visible ? 'text' : 'password'} value={value} /><button aria-label={visible ? `${label} 숨기기` : `${label} 보기`} aria-pressed={visible} disabled={disabled} onClick={onVisibility} type="button">{visible ? '숨기기' : '보기'}</button></div></div>
}

function ActivationStateCard({ state, account, mobile, onRetry }: { state: Exclude<ActivationState, 'verifying' | 'valid' | 'submitting'>; account: ActivationAccount; mobile: boolean; onRetry: () => void }) {
  const card = stateContent(state)
  const headingRef = useRef<HTMLHeadingElement>(null)
  useEffect(() => { headingRef.current?.focus() }, [state])
  const mobileSuccess = mobile && state === 'success'
  return (
    <section className={`activation-state-card ${state}`} aria-live="polite">
      <span aria-hidden="true">{card.icon}</span><h1 ref={headingRef} tabIndex={-1}>{card.title}</h1>
      <p>{mobileSuccess ? '계정 활성화가 완료되었습니다. 팜노트 앱으로 돌아가 등록된 이메일과 설정한 비밀번호로 로그인해 주세요.' : card.body}</p>
      {card.note && <div>{mobileSuccess ? '이 화면에서 앱이 자동으로 열리거나 자동으로 로그인되지 않습니다. 사용한 초대 링크는 다시 사용할 수 없습니다.' : card.note}</div>}
      {state === 'success' && (account.email || account.emailHint) && <aside><strong><ActivationEmail value={mobile ? account.emailHint || account.email : account.email || account.emailHint} /></strong></aside>}
      {state === 'server_error' ? <button className="activation-submit" onClick={onRetry} type="button">다시 시도</button> : <Link className="activation-submit" to="/login">{mobileSuccess ? '확인' : '로그인 화면으로 이동'}</Link>}
      {state === 'server_error' && <Link className="activation-secondary" to="/login">로그인 화면으로 이동</Link>}
      {state === 'already_used' && <Link className="activation-secondary" to="https://pharm-note.com/support">비밀번호 재설정</Link>}
      <ActivationFooter mobile={mobile} showHelp={!mobile} />
    </section>
  )
}

function ActivationEmail({ value }: { value: string }) {
  const separator = value.lastIndexOf('@')
  if (separator < 0) return value
  return <>{value.slice(0, separator)}<wbr /><span className="activation-email-domain">{value.slice(separator)}</span></>
}

function ActivationFooter({ mobile, showHelp = true }: { mobile: boolean; showHelp?: boolean }) {
  return <footer className="activation-footer"><div><Link to="https://pharm-note.com/privacy">개인정보 처리방침</Link><span>·</span><Link to="https://pharm-note.com/support">고객지원</Link></div>{showHelp && <p>도움이 필요하신가요? 관리자에게 문의하세요.{!mobile && ' 본인 소속 조직의 데이터만 조회됩니다.'}</p>}</footer>
}

function mobileLayout() {
  return typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 720px)').matches
}

function subscribeMobileLayout(notify: () => void) {
  if (typeof window.matchMedia !== 'function') return () => undefined
  const query = window.matchMedia('(max-width: 720px)')
  query.addEventListener('change', notify)
  return () => query.removeEventListener('change', notify)
}

function passwordRules(password: string, confirmation: string, email: string): Rule[] {
  const normalized = password.toLowerCase()
  const emailLocal = email.toLowerCase().split('@')[0]
  return [
    { label: '8자 이상 100자 이하', ok: password.length >= 8 && password.length <= 100 },
    { label: '영문 대문자 포함', ok: /[A-Z]/.test(password) },
    { label: '영문 소문자 포함', ok: /[a-z]/.test(password) },
    { label: '숫자 포함', ok: /[0-9]/.test(password) },
    { label: '특수문자 포함', ok: /[^\p{L}\p{N}]/u.test(password) },
    { label: '이메일과 다른 안전한 비밀번호', ok: password.length > 0 && !isUnsafePassword(normalized) && (!emailLocal || !normalized.includes(emailLocal)) },
    { label: '비밀번호 일치', ok: password.length > 0 && password === confirmation },
  ]
}

function activationState(value?: string): ActivationState {
  if (value === 'valid' || value === 'success' || value === 'expired' || value === 'already_used' || value === 'revoked' || value === 'cancelled' || value === 'invalid') return value
  return 'invalid'
}

function stateContent(state: Exclude<ActivationState, 'verifying' | 'valid' | 'submitting'>) {
  if (state === 'success') return { icon: '✓', title: '계정 활성화가 완료되었습니다', body: '등록된 이메일과 설정한 비밀번호로 로그인할 수 있습니다.', note: '보안을 위해 자동으로 로그인하지 않습니다. 사용한 초대 링크는 다시 사용할 수 없습니다.' }
  if (state === 'expired') return { icon: '!', title: '초대 링크가 만료되었습니다', body: '이 링크는 발송 후 48시간이 지나 사용할 수 없습니다. 관리자에게 새 초대 이메일을 요청해 주세요.', note: '관리자에게 새 초대를 요청하세요. 이 화면에서는 초대를 재발송할 수 없습니다.' }
  if (state === 'already_used') return { icon: '✓', title: '이미 사용한 초대 링크입니다', body: '계정 활성화가 이미 완료되었을 수 있습니다. 등록된 이메일로 로그인해 주세요.' }
  if (state === 'revoked') return { icon: '!', title: '더 이상 사용할 수 없는 초대 링크입니다', body: '새 초대 이메일이 발송되었습니다. 가장 최근에 받은 이메일의 링크를 사용해 주세요.' }
  if (state === 'cancelled') return { icon: '×', title: '취소된 초대입니다', body: '관리자가 이 계정 초대를 취소했습니다. 계정이 필요하면 관리자에게 문의해 주세요.' }
  if (state === 'server_error') return { icon: '!', title: '계정 활성화를 완료하지 못했습니다', body: '잠시 후 다시 시도해 주세요. 문제가 계속되면 관리자에게 문의해 주세요.', note: '처리 결과를 확인할 수 없습니다. 다시 시도하면 초대 링크 상태를 확인합니다. 입력한 비밀번호는 이 화면에 남기지 않습니다.' }
  return { icon: '?', title: '초대 링크를 확인할 수 없습니다', body: '링크가 올바르지 않거나 손상되었습니다. 이메일의 링크를 다시 확인해 주세요.' }
}

function formatExpiry(value: string) {
  return new Intl.DateTimeFormat('ko-KR', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))
}

function screenId(state: ActivationState, password: string, confirmation: string, inlineError: string | null, email: string) {
  if (state === 'verifying') return 'AUTH-ACT-VERIFYING'
  if (state === 'submitting') return 'AUTH-ACT-SUBMITTING'
  if (state === 'success') return 'AUTH-ACT-SUCCESS'
  if (state === 'expired') return 'AUTH-ACT-EXPIRED'
  if (state === 'already_used') return 'AUTH-ACT-ALREADY-USED'
  if (state === 'revoked') return 'AUTH-ACT-INVALIDATED'
  if (state === 'cancelled') return 'AUTH-ACT-CANCELLED'
  if (state === 'invalid') return 'AUTH-ACT-INVALID'
  if (state === 'server_error') return 'AUTH-ACT-SERVER-ERROR'
  if (inlineError) return 'AUTH-ACT-WEAK-PASSWORD'
  if (confirmation && password !== confirmation) return 'AUTH-ACT-MISMATCH'
  if (password && (isUnsafePassword(password.toLowerCase()) || (email && password.toLowerCase().includes(email.toLowerCase().split('@')[0])))) return 'AUTH-ACT-UNSAFE-BLOCKED'
  if (password) return 'AUTH-ACT-PARTIAL-RULES'
  return 'AUTH-ACT-WEB-VALID-1440 AUTH-ACT-WEB-VALID-1024 AUTH-ACT-MOBILE-VALID-390'
}

function isUnsafePassword(normalized: string) {
  return commonPasswords.has(normalized) || normalized.includes('pharmnote')
}
