import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react'

interface AuditActionDialogProps {
  open: boolean
  title: string
  description: string
  confirmLabel: string
  busy?: boolean
  error?: string | null
  danger?: boolean
  confirmDisabled?: boolean
  lockedReason?: string | null
  children?: ReactNode
  onCancel: () => void
  onConfirm: (reason: string) => void | Promise<void>
}

export function AuditActionDialog({
  open,
  title,
  description,
  confirmLabel,
  busy = false,
  error,
  danger = false,
  confirmDisabled = false,
  lockedReason,
  children,
  onCancel,
  onConfirm,
}: AuditActionDialogProps) {
  const [reason, setReason] = useState('')
  const dialogRef = useRef<HTMLElement>(null)

  useEffect(() => {
    if (!open) return
    setReason('')
    const previous = document.activeElement
    dialogRef.current?.querySelector('textarea')?.focus()
    return () => { if (previous instanceof HTMLElement && previous.isConnected) previous.focus() }
  }, [open])

  if (!open) return null
  const submittedReason = lockedReason ?? reason

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!busy && !confirmDisabled && submittedReason.trim()) void onConfirm(submittedReason.trim())
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === 'Escape' && !busy) { event.preventDefault(); onCancel(); return }
    if (event.key !== 'Tab') return
    const controls = [...event.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [href], [tabindex="0"]')]
    const first = controls[0]
    const last = controls.at(-1)
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus() }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus() }
  }

  return (
    <div className="dialog-backdrop" role="presentation">
      <section ref={dialogRef} onKeyDown={handleKeyDown} aria-describedby="audit-dialog-description" aria-labelledby="audit-dialog-title" aria-modal="true" className="audit-dialog" role="dialog">
        <form onSubmit={submit}>
          <header>
            <p className="eyebrow">변경 확인</p>
            <h2 id="audit-dialog-title">{title}</h2>
            <p id="audit-dialog-description">{description}</p>
          </header>
          {children}
          <label>
            변경 사유 <span aria-hidden="true">*</span>
            <textarea
              maxLength={500}
              onChange={(event) => setReason(event.target.value)}
              placeholder="감사 이력에 남길 구체적인 사유를 입력하세요."
              required
              readOnly={lockedReason != null}
              rows={4}
              value={submittedReason}
            />
          </label>
          {error && <div className="form-error" role="alert">{error}</div>}
          <footer>
            <button className="secondary-button" disabled={busy} onClick={onCancel} type="button">취소</button>
            <button className={danger ? 'danger-button' : 'primary-button small'} disabled={busy || confirmDisabled || !submittedReason.trim()} type="submit">
              {busy ? '처리 중…' : confirmLabel}
            </button>
          </footer>
        </form>
      </section>
    </div>
  )
}
