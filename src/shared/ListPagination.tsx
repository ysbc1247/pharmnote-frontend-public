export function ListPagination({ count, page, pageSize, onChange, label = '목록 페이지', disabled = false }: { count: number; page: number; pageSize: number; onChange: (page: number) => void; label?: string; disabled?: boolean }) {
  const pages = Math.max(1, Math.ceil(count / pageSize))
  return <nav aria-label={label} className="list-pagination"><span>{count.toLocaleString('ko-KR')}건 · {page} / {pages}</span><button className="secondary-button" disabled={disabled || page <= 1} onClick={() => onChange(page - 1)} type="button">이전</button><button className="secondary-button" disabled={disabled || page >= pages} onClick={() => onChange(page + 1)} type="button">다음</button></nav>
}
