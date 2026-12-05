import { useEffect, useRef, type KeyboardEvent } from 'react'

export function useDialogFocus<T extends HTMLElement>({ onDismiss, busy = false }: {
  onDismiss: () => void
  busy?: boolean
}) {
  const ref = useRef<T>(null)
  useEffect(() => {
    const opener = document.activeElement
    focusable(ref.current)[0]?.focus()
    return () => { if (opener instanceof HTMLElement && opener.isConnected) opener.focus() }
  }, [])

  function onKeyDown(event: KeyboardEvent<T>) {
    if (event.defaultPrevented || !(event.target instanceof Element)
      || event.target.closest('[role="dialog"]') !== ref.current) return
    if (event.key === 'Escape' && !busy) {
      event.preventDefault()
      event.stopPropagation()
      onDismiss()
    }
    if (event.key !== 'Tab') return
    const controls = focusable(ref.current)
    const first = controls[0]
    const last = controls.at(-1)
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault(); last?.focus()
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault(); first?.focus()
    }
  }
  return { ref, onKeyDown }
}

function focusable(root: HTMLElement | null) {
  return [...(root?.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled):not([type="hidden"]), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex="0"]') ?? [])]
    .filter(element => !element.closest('[hidden], [aria-hidden="true"]')
      && getComputedStyle(element).display !== 'none'
      && getComputedStyle(element).visibility !== 'hidden')
}
