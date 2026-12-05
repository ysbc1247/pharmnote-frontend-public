export function today() {
  const now = new Date()
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000)
  return local.toISOString().slice(0, 10)
}

export function operationError(caught: unknown, fallback: string) {
  if (caught instanceof Error && caught.name === 'ApiError') return caught.message
  return fallback
}
