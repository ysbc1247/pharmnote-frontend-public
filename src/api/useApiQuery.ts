import { useCallback, useEffect, useRef, useState } from 'react'
import { api, ApiError, type RequestContext } from './client'
import { useAuth } from '../auth/authContextState'
import type { ApiEnvelope, PageMeta } from './types'

interface ApiQueryState<T> {
  data: T | null
  loading: boolean
  error: string | null
  correlationId: string | null
  meta: PageMeta | null
  reload: () => Promise<void>
}

interface QuerySnapshot<T> extends Omit<ApiQueryState<T>, 'reload'> {
  path: string | null
  context: RequestContext | null
}

export function useApiQuery<T>(path: string | null, allPages = false): ApiQueryState<T> {
  const { logout, requestContext } = useAuth()
  const requestSequence = useRef(0)
  const [snapshot, setSnapshot] = useState<QuerySnapshot<T>>(() => ({
    path, context: requestContext, data: null, loading: Boolean(path && requestContext),
    error: null, correlationId: null, meta: null,
  }))

  const reload = useCallback(async () => {
    const sequence = ++requestSequence.current
    const current = () => sequence === requestSequence.current
    const empty = {
      path, context: requestContext, data: null, loading: Boolean(path && requestContext),
      error: null, correlationId: null, meta: null,
    }
    // Data from another record or session must never remain actionable while loading.
    setSnapshot((previous) => ({
      ...empty,
      data: previous.path === path && previous.context === requestContext ? previous.data : null,
    }))
    if (!path || !requestContext) return
    try {
      let response: ApiEnvelope<T> | null
      if (allPages) {
        response = await readAllPages<T>(path, requestContext, current)
      } else {
        response = await api.get<T>(path, requestContext)
      }
      if (!current() || !response) return
      setSnapshot({ ...empty, data: response.data, meta: response.meta, correlationId: response.correlationId, loading: false })
    } catch (caught) {
      if (!current()) return
      if (caught instanceof ApiError && caught.status === 401) {
        await logout()
        return
      }
      setSnapshot({
        ...empty, loading: false,
        error: caught instanceof Error ? caught.message : '데이터를 불러오지 못했습니다.',
        correlationId: caught instanceof ApiError ? caught.correlationId ?? null : null,
      })
    }
  }, [allPages, logout, path, requestContext])

  useEffect(() => {
    void reload()
    return () => { requestSequence.current += 1 }
  }, [reload])

  const matches = snapshot.path === path && snapshot.context === requestContext
  return matches ? { ...snapshot, reload } : {
    data: null, loading: Boolean(path && requestContext), error: null,
    correlationId: null, meta: null, reload,
  }
}

async function readAllPages<T>(path: string, context: RequestContext, current: () => boolean): Promise<ApiEnvelope<T> | null> {
  const [pathname, search = ''] = path.split('?')
  const params = new URLSearchParams(search)
  params.set('page', '0')
  params.set('size', '100')
  const rows: unknown[] = []
  let page = 0
  let totalPages = 1
  let response: ApiEnvelope<T> | null = null
  do {
    params.set('page', String(page))
    response = await api.get<T>(`${pathname}?${params}`, context)
    if (!current()) return null
    if (!Array.isArray(response.data)) throw new Error('목록 응답을 확인할 수 없습니다.')
    rows.push(...response.data)
    totalPages = response.meta?.totalPages ?? 1
    if (!Number.isInteger(totalPages) || totalPages < 0 || (response.data.length === 0 && page + 1 < totalPages)) {
      throw new Error('목록을 모두 불러오지 못했습니다. 다시 시도해 주세요.')
    }
    page += 1
  } while (page < totalPages)
  return response && { ...response, data: rows as T }
}
