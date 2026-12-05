import { useEffect, useRef } from 'react'

/** Prevent a completed command from changing a different editor or starting its next write. */
export function useCatalogOperation(scope: string) {
  const renderedScope = useRef(scope)
  renderedScope.current = scope
  const current = useRef({ scope, mounted: true, pending: false })
  useEffect(() => {
    const lifetime = { scope, mounted: true, pending: false }
    current.current = lifetime
    return () => { lifetime.mounted = false }
  }, [scope])

  return {
    begin() {
      const lifetime = current.current
      if (!lifetime.mounted || lifetime.pending || lifetime.scope !== renderedScope.current) return null
      lifetime.pending = true
      return {
        isCurrent: () => current.current === lifetime && lifetime.mounted && lifetime.scope === renderedScope.current,
        finish: () => { lifetime.pending = false },
      }
    },
  }
}
