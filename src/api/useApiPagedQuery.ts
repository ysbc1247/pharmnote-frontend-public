import { useApiQuery } from './useApiQuery'

/** Collect every server page for selectors and lists filtered locally. */
export function useApiPagedQuery<T>(path: string | null) {
  return useApiQuery<T[]>(path, true)
}
