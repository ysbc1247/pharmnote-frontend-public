const labels: Record<string, string> = {
  active: '사용 중',
  inactive: '사용 중지',
  pending_activation: '활성화 대기',
  locked: '잠김',
  draft: '작성 중',
  submitted: '확인 대기',
  supplier_reviewing: '검토 중',
  returned: '반려',
  posted: '확정',
  reversed: '취소됨',
  requested: '요청',
  in_review: '확인 중',
  revision_requested: '반송',
  processing: '처리 중',
  scheduled: '예정',
  completed: '완료',
  cancelled: '취소',
  shipped: '출고',
  shortage: '품절',
  open: '후속 필요',
  partially_fulfilled: '부분 처리',
  fulfilled: '처리 완료',
  inspection_pending: '검사 대기',
  available: '판매 가능',
  disposed: '폐기',
}

export function StatusBadge({ status }: { status: string }) {
  return (
    <span className={`status-badge status-${status}`}>
      {labels[status] ?? status}
    </span>
  )
}
