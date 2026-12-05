import '../styles/statement-pagination.css'
import { useLayoutEffect, useRef, useState } from 'react'
import type { PurchaseStatement } from '../api/types'
import { TradeStatementCutLine, TradeStatementDocument, type TradeStatementMode } from './TradeStatementDocument'
import { combinedStatementsFit, paginateStatement, type StatementMetrics, type StatementSlice } from './statementPagination'

interface Props {
  statements: PurchaseStatement[]
  mode: TradeStatementMode
  copyLabel?: '거래처 보관용' | '출고용'
  preview: boolean
  combine?: boolean
  onReady?: (ready: boolean) => void
  onLayoutError?: (message: string) => void
}
interface PagePart { index: number; slice: StatementSlice; pageNumber: number; pageCount: number }

export function TradeStatementPages({ statements, mode, copyLabel, preview, combine = false, onReady, onLayoutError }: Props) {
  const key = JSON.stringify({ statements, mode, copyLabel, preview, combine })
  const measure = useRef<HTMLDivElement>(null)
  const output = useRef<HTMLDivElement>(null)
  const [layout, setLayout] = useState<{ key: string; pages: PagePart[][]; error?: string } | null>(null)
  const ready = layout?.key === key && !layout.error

  useLayoutEffect(() => {
    let active = true
    let assetsReady = false
    onReady?.(false)
    const fail = (error: unknown) => {
      if (!active) return
      const message = error instanceof Error ? error.message : '출력 배치를 확인하지 못했습니다.'
      setLayout({ key, pages: [], error: message })
      onLayoutError?.(message)
      onReady?.(false)
    }
    const calculate = () => {
      if (!active || !assetsReady || !measure.current) return
      const area = measure.current
      try {
        const height = (area.querySelector('[data-print-height]')?.getBoundingClientRect().height ?? 0) - 2
        const docs = Array.from(area.querySelectorAll<HTMLElement>('.supplier-trade-statement'))
        if (height <= 0 || !docs.length || docs.length !== statements.length || docs.some(doc => doc.getBoundingClientRect().height <= 0)) {
          throw new Error('출력 페이지의 크기를 확인하지 못했습니다. 다시 준비해 주세요.')
        }
        const metrics: StatementMetrics[] = docs.map(doc => {
          const box = doc.getBoundingClientRect()
          const rows = Array.from(doc.querySelectorAll<HTMLElement>('[data-statement-product-row]'))
          const header = (rows[0]?.getBoundingClientRect().top ?? doc.querySelector('.supplier-statement-lines thead')!.getBoundingClientRect().bottom) - box.top
          const rowHeights = rows.map(row => row.getBoundingClientRect().height)
          const continuationFooter = parseFloat(getComputedStyle(doc).paddingBottom) + 1 + (doc.querySelector('.supplier-statement-page-number')?.getBoundingClientRect().height ?? 0) + 8
          return { header, rows: rowHeights, continuationFooter, finalFooter: box.height - header - rowHeights.reduce((a, b) => a + b, 0) }
        })
        const cutHeight = area.querySelector('.supplier-statement-cut-line')!.getBoundingClientRect().height
        const pages: PagePart[][] = combine && combinedStatementsFit(metrics, cutHeight, height)
          ? [metrics.map((item, index) => ({ index, slice: { from: 0, to: item.rows.length, final: true }, pageNumber: 1, pageCount: 1 }))]
          : metrics.flatMap((item, index) => {
            const slices = paginateStatement(item, height)
            return slices.map((slice, page) => [{ index, slice, pageNumber: page + 1, pageCount: slices.length }])
          })
        setLayout(previous => JSON.stringify(previous) === JSON.stringify({ key, pages }) ? previous : { key, pages })
      } catch (error) {
        fail(error)
      }
    }
    const prepare = async () => {
      await document.fonts?.ready
      const images = Array.from(measure.current?.querySelectorAll('img') ?? [])
      await Promise.all(images.map(image => image.decode?.()))
      assetsReady = true
      calculate()
    }
    void prepare().catch(fail)
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(calculate)
    if (measure.current) observer?.observe(measure.current)
    return () => { active = false; observer?.disconnect() }
  }, [key, statements.length, combine, onReady, onLayoutError])

  // Report readiness after the matching pages have committed, with printable geometry.
  useLayoutEffect(() => {
    if (!ready) return
    let active = true
    const acknowledge = async () => {
      await document.fonts?.ready
      const images = Array.from(output.current?.querySelectorAll<HTMLImageElement>('.supplier-statement-print-page img') ?? [])
      await Promise.all(images.map(image => image.decode?.()))
      if (!active) return
      const pages = Array.from(output.current?.querySelectorAll<HTMLElement>('.supplier-statement-print-page') ?? [])
      if (!pages.length || pages.length !== layout.pages.length || pages.some(page => {
        const box = page.getBoundingClientRect()
        return box.width <= 0 || box.height <= 0
      })) throw new Error('출력할 페이지가 준비되지 않았습니다. 다시 준비해 주세요.')
      onReady?.(true)
    }
    void acknowledge().catch(error => {
      if (!active) return
      onReady?.(false)
      onLayoutError?.(error instanceof Error ? error.message : '출력 이미지를 준비하지 못했습니다.')
    })
    return () => { active = false }
  }, [key, layout, ready, onReady, onLayoutError])

  return <div ref={output} className="supplier-statement-pagination">
    <div ref={measure} aria-hidden="true" className="supplier-statement-measure no-print">
      <div data-print-height />
      {statements.map(statement => <TradeStatementDocument key={statement.id} statement={statement} mode={mode} copyLabel={copyLabel} preview={preview} pageNumber={1} pageCount={1} />)}
      <TradeStatementCutLine label="절취선" />
    </div>
    {layout?.key === key && layout.error && <p role="alert">{layout.error}</p>}
    {!ready && !layout?.error && <p className="no-print" role="status">출력 페이지를 준비하고 있습니다.</p>}
    {ready && layout.pages.map((parts, page) => <section aria-label={`출력 페이지 ${page + 1}`} className="supplier-statement-print-page" key={page}>
      {parts.map((part, index) => <div key={part.index}>
        {index > 0 && <TradeStatementCutLine label="절취선" />}
        <TradeStatementDocument statement={statements[part.index]} mode={mode} copyLabel={copyLabel} preview={preview}
          pageLines={statements[part.index].lines.filter(line => line.lineType !== 'bonus').slice(part.slice.from, part.slice.to)}
          showTotals={part.slice.final} pageNumber={part.pageNumber} pageCount={part.pageCount} />
      </div>)}
    </section>)}
  </div>
}
