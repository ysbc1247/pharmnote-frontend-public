import { Fragment, useState } from 'react'
import type { Product, ProductFamily } from '../../api/types'
import { ListPagination } from '../../shared/ListPagination'
import { QueryState } from '../../shared/QueryState'
import { StatusBadge } from '../../shared/StatusBadge'

export function ProductListTable({ products, families, page, onPageChange, onOpen, timeZone = 'Asia/Seoul' }: { timeZone?: string; products: Product[]; families: ProductFamily[]; page: number; onPageChange: (page: number) => void; onOpen: (id: string) => void }) {
  const [showCreator, setShowCreator] = useState(false)
  const [showCreatedAt, setShowCreatedAt] = useState(false)
  const createdAt = (value?: string) => value && !Number.isNaN(Date.parse(value)) ? new Intl.DateTimeFormat('ko-KR', { timeZone, dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : '기록 없음'
  const [pageSize, setPageSize] = useState(25)
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const [showCode, setShowCode] = useState(false)
  const [showId, setShowId] = useState(false)
  const [showDispatch, setShowDispatch] = useState(false)
  const [showRetail, setShowRetail] = useState(false)
  const [showMemo, setShowMemo] = useState(false)
  const money = (value: number | null | undefined) => value == null ? '미등록' : new Intl.NumberFormat('ko-KR', { style: 'currency', currency: 'KRW', maximumFractionDigits: 4 }).format(value)
  const [sort, setSort] = useState<'code' | 'name'>('code')
  const [direction, setDirection] = useState(1)
  const pages = Math.max(1, Math.ceil(products.length / pageSize))
  const current = Math.min(Math.max(1, Math.floor(page)), pages)
  const rows = [...products].sort((a, b) => direction * (a[sort] ?? '').localeCompare(b[sort] ?? '', 'ko-KR', { numeric: true })).slice((current - 1) * pageSize, current * pageSize)
  const sortBy = (value: typeof sort) => { setDirection(sort === value ? -direction : 1); setSort(value); onPageChange(1) }
  return <section className="source-master-list" aria-label="제품 목록">
    <div className="source-list-columns"><label>페이지당 제품<select aria-label="페이지당 제품" value={pageSize} onChange={event => { setPageSize(Number(event.target.value)); onPageChange(1) }}>{[25, 50, 100].map(size => <option key={size} value={size}>{size}개</option>)}</select></label><span>컬럼 표시</span><label><input checked={showId} onChange={event => setShowId(event.target.checked)} type="checkbox" />제품 식별자</label><label><input checked={showDispatch} onChange={event => setShowDispatch(event.target.checked)} type="checkbox" />담당자출고가</label><label><input checked={showRetail} onChange={event => setShowRetail(event.target.checked)} type="checkbox" />권장 소비자가</label><label><input checked={showMemo} onChange={event => setShowMemo(event.target.checked)} type="checkbox" />메모</label><label><input checked={showCode} onChange={event => setShowCode(event.target.checked)} type="checkbox" />제품 코드</label><label><input checked={showCreator} onChange={event => setShowCreator(event.target.checked)} type="checkbox" />등록자</label><label><input checked={showCreatedAt} onChange={event => setShowCreatedAt(event.target.checked)} type="checkbox" />등록일시</label></div>
    <div className="panel table-panel source-list-table"><div className="source-list-scroll"><table aria-label="제품 목록">
      <thead><tr>{showId && <th>제품 식별자</th>}{showCode && <th aria-sort={sort === 'code' ? direction === 1 ? 'ascending' : 'descending' : 'none'}><button onClick={() => sortBy('code')} type="button">제품 코드 ↕</button></th>}<th aria-sort={sort === 'name' ? direction === 1 ? 'ascending' : 'descending' : 'none'}><button onClick={() => sortBy('name')} type="button">제품명 ↕</button></th><th>카테고리</th><th>제품군</th><th>최소단위</th><th>종류/사이즈</th><th>규격</th>{showDispatch && <th className="numeric">담당자출고가</th>}<th className="numeric">거래처매출가</th>{showRetail && <th className="numeric">권장 소비자가</th>}{showMemo && <th>메모</th>}{showCreator && <th>등록자</th>}{showCreatedAt && <th>등록일시</th>}<th>활성 준비</th><th>상태</th><th><span className="sr-only">상세</span></th></tr></thead>
      <tbody>{rows.map(product => {
        const variants = variantRows(product, expanded.has(product.id))
        const entries = variants.length ? variants : [null]
        const activeCount = product.variants.filter(variant => variant.status === 'active').length
        const rowSpan = entries.length
        const toggle = () => setExpanded(current => { const next = new Set(current); if (next.has(product.id)) next.delete(product.id); else next.add(product.id); return next })
        return <Fragment key={product.id}>{entries.map((variant, index) => <tr key={variant?.id ?? product.id}>
          {index === 0 && <>{showId && <td rowSpan={rowSpan} className="source-list-id">{product.id}</td>}{showCode && <td rowSpan={rowSpan}>{product.code ?? '코드 미등록'}</td>}<td rowSpan={rowSpan} className="source-list-name"><button className="source-list-link" onClick={() => onOpen(product.id)} type="button">{product.name}</button>{product.productNameAbbr && <small>판매표시명: {product.productNameAbbr}</small>}</td><td rowSpan={rowSpan}>{product.categoryName ?? '미지정'}</td><td rowSpan={rowSpan}>{families.find(family => family.id === product.productFamilyId)?.name ?? '미지정'}</td><td rowSpan={rowSpan}>{[...new Set(product.variants.filter(item => item.status === 'active').map(item => item.baseUnit))].join(' · ') || '미등록'}</td></>}
          <td className="catalog-variant-list">{variant?.displayName ?? '활성 종류/사이즈 없음'}{index === entries.length - 1 && activeCount > 3 && <button type="button" aria-expanded={expanded.has(product.id)} onClick={toggle}>{expanded.has(product.id) ? '접기' : `전체 ${activeCount}개 보기`}</button>}</td>
          <td className="catalog-variant-list">{variant ? variant.specificationText?.trim() || '규격 미입력' : '—'}</td>
          {index === 0 && <>{showDispatch && <td rowSpan={rowSpan} className="numeric">{money(product.dispatchUnitPrice)}</td>}<td rowSpan={rowSpan} className="numeric">{product.hasCurrentDefaultSalePrice === false ? <span className="source-list-warning">가격 없음</span> : money(product.defaultSalePrice)}</td>{showRetail && <td rowSpan={rowSpan} className="numeric">{money(product.recommendedRetailPrice)}</td>}{showMemo && <td rowSpan={rowSpan} className="source-list-note">{product.memo || '—'}</td>}<>{showCreator && <td rowSpan={rowSpan}>{product.createdByUserName?.trim() || '기록 없음'}</td>}{showCreatedAt && <td rowSpan={rowSpan}>{createdAt(product.createdAt)}</td>}</><td rowSpan={rowSpan}><span className={product.activationReady ? 'source-list-ready' : 'source-list-warning'}>{product.activationReady === undefined ? '확인 필요' : product.activationReady ? '충족' : '미충족'}</span></td><td rowSpan={rowSpan}><StatusBadge status={product.status} /></td><td rowSpan={rowSpan}><button aria-label={`${product.name} 상세`} className="secondary-button" onClick={() => onOpen(product.id)} type="button">상세</button></td></>}
        </tr>)}</Fragment>
      })}</tbody>
    </table></div><QueryState empty={!rows.length} emptyTitle="조건에 맞는 제품이 없습니다." emptyDescription="검색어나 필터를 바꿔 다시 확인해 주세요." error={null} loading={false} variant="no-results" /><ListPagination label="제품 목록 페이지" count={products.length} page={current} pageSize={pageSize} onChange={onPageChange} /></div>
  </section>
}

function variantRows(product: Product, expanded: boolean) {
  const variants = product.variants.filter(variant => variant.status === 'active')
  return expanded ? variants : variants.slice(0, 3)
}
