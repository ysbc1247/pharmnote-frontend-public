interface QueryStateProps {
  loading: boolean
  error: string | null
  correlationId?: string | null
  empty?: boolean
  emptyTitle?: string
  emptyDescription?: string
  onRetry?: () => void
  variant?: 'default' | 'permission' | 'conflict' | 'no-results'
}

export function QueryState({
  loading,
  error,
  correlationId,
  empty,
  emptyTitle = '표시할 항목이 없습니다.',
  emptyDescription = '조건을 바꾸거나 새 항목을 등록해 보세요.',
  onRetry,
  variant = 'default',
}: QueryStateProps) {
  if (loading) {
    return (
      <div className="query-state query-state-loading" aria-live="polite">
        <span className="spinner" aria-hidden="true" />
        <strong>운영 데이터를 불러오는 중입니다.</strong>
        <span>잠시만 기다려 주세요.</span>
      </div>
    )
  }
  if (error) {
    return (
      <div className={`query-state error query-state-${variant}`} role="alert">
        <span className="query-state-symbol" aria-hidden="true">!</span>
        <strong>{error}</strong>
        {correlationId && <small>문의 코드 {correlationId}</small>}
        {onRetry && (
          <button className="secondary-button" onClick={onRetry} type="button">
            다시 시도
          </button>
        )}
      </div>
    )
  }
  if (empty) {
    return (
      <div className={`query-state query-state-${variant}`}>
        <span className="query-state-symbol" aria-hidden="true">{variant === 'no-results' ? '⌕' : '＋'}</span>
        <strong>{emptyTitle}</strong>
        <span>{emptyDescription}</span>
      </div>
    )
  }
  return null
}
