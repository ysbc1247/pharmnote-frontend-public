import { useContext, useEffect, useRef } from 'react'
import { UNSAFE_NavigationContext } from 'react-router-dom'

/** Scope the prompt to this mounted composer; restore the router methods on exit. */
export function useCatalogNavigationGuard(dirty: boolean, unresolved: boolean) {
  const context = useContext(UNSAFE_NavigationContext)
  const state = useRef({ dirty, unresolved, bypass: false })
  state.current.dirty = dirty
  state.current.unresolved = unresolved
  const message = () => state.current.unresolved ? '저장 결과를 아직 확인하지 못했습니다. 같은 작업으로 결과를 확인할 때까지 화면을 유지하세요. 그래도 이동하시겠습니까?' : '입력한 내용을 저장하지 않고 이동하시겠습니까?'
  useEffect(() => {
    if (!context) return
    const navigator = context.navigator
    const push = navigator.push, replace = navigator.replace, go = navigator.go
    const allow = () => !state.current.dirty || state.current.bypass || window.confirm(message())
    const guardedPush: typeof push = (...args) => { if (allow()) push.apply(navigator, args) }
    const guardedReplace: typeof replace = (...args) => { if (allow()) replace.apply(navigator, args) }
    const guardedGo: typeof go = (...args) => { if (allow()) go.apply(navigator, args) }
    navigator.push = guardedPush; navigator.replace = guardedReplace; navigator.go = guardedGo
    let index = window.history.state?.idx as number | undefined
    let restoring = false
    const pop = (event: PopStateEvent) => {
      const target = event.state?.idx as number | undefined
      if (restoring) { restoring = false; event.stopImmediatePropagation(); return }
      if (state.current.dirty && !state.current.bypass && typeof target === 'number' && typeof index === 'number' && target !== index && !window.confirm(message())) {
        event.stopImmediatePropagation(); restoring = true; window.history.go(index - target); return
      }
      index = target
    }
    window.addEventListener('popstate', pop, true)
    return () => {
      if (navigator.push === guardedPush) navigator.push = push
      if (navigator.replace === guardedReplace) navigator.replace = replace
      if (navigator.go === guardedGo) navigator.go = go
      window.removeEventListener('popstate', pop, true)
    }
  }, [context])
  return (action: () => void) => { state.current.bypass = true; try { action() } finally { state.current.bypass = false } }
}
