import { useEffect, useRef } from 'react'
import type { RequestContext } from '../api/client'

/** A command may finish on the server after its user, session or editor has changed. */
export function useUserMutation(scope: string, context: RequestContext | null) {
  const rendered = useRef({ scope, context })
  rendered.current = { scope, context }
  const current = useRef({ scope, context, mounted: true, pending: false, command: '', key: '' })
  useEffect(() => {
    const lifetime = { scope, context, mounted: true, pending: false, command: '', key: '' }
    current.current = lifetime
    return () => { lifetime.mounted = false }
  }, [scope, context])
  return {
    begin() {
      const lifetime = current.current
      const isCurrent = () => current.current === lifetime && lifetime.mounted
        && rendered.current.scope === lifetime.scope && rendered.current.context === lifetime.context
      if (!context || !isCurrent() || lifetime.pending) return null
      lifetime.pending = true
      return {
        isCurrent,
        idempotencyKey(command: unknown) {
          const fingerprint = JSON.stringify(command)
          if (fingerprint !== lifetime.command) { lifetime.command = fingerprint; lifetime.key = crypto.randomUUID() }
          return lifetime.key
        },
        acknowledge() { lifetime.command = ''; lifetime.key = '' },
        finish() { lifetime.pending = false },
      }
    },
  }
}
