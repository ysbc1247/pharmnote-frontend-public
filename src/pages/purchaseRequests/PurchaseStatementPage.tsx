import { useCallback, useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ApiError } from '../../api/client'
import type { PurchaseStatement } from '../../api/types'
import { useApiQuery } from '../../api/useApiQuery'
import { useAuth } from '../../auth/authContextState'
import { printPurchaseStatement } from '../../purchase/purchaseRequestApi'
import { QueryState } from '../../shared/QueryState'
import { SupplierTopbar } from '../../supplier/SupplierShell'
import { TradeStatementPages } from '../../supplier/TradeStatementPages'
import { printNamedStatement, purchaseStatementFilename, useDocumentFilename } from '../../shared/statementOutput'

export function PurchaseStatementPage() {
  const { requestId } = useParams()
  const { session, requestContext, hasRole } = useAuth()
  const scope = [requestContext?.tenantSubdomain, session?.user.id, requestId, hasRole('supplier')].join(':')
  return <PurchaseStatementWorkspace key={scope} />
}

function PurchaseStatementWorkspace() {
  const { requestId } = useParams()
  const navigate = useNavigate()
  const { hasRole, requestContext } = useAuth()
  const isSupplier = hasRole('supplier')
  const [params, setParams] = useSearchParams()
  const copy = params.get('copy') === 'shipping' ? 'shipping' : 'storage'
  const copyLabel = copy === 'shipping' ? '출고용' : '거래처 보관용'
  const statementQuery = useApiQuery<PurchaseStatement>(
    requestId ? `/api/v1/purchase-requests/${encodeURIComponent(requestId)}/statement` : null,
  )
  const [statement, setStatement] = useState<PurchaseStatement | null>(null)
  const [printing, setPrinting] = useState(false)
  const active = useRef(true)
  const printInFlight = useRef(false)
  const pendingPrint = useRef<{ copy: string; format: 'pdf' | 'print'; key: string } | null>(null)
  const [pendingFormat, setPendingFormat] = useState<'pdf' | 'print' | null>(null)
  const [printReady, setPrintReady] = useState(false)
  const [layoutGeneration, setLayoutGeneration] = useState(0)
  const [layoutError, setLayoutError] = useState<string | null>(null)
  const printRegion = useRef<HTMLElement>(null)
  const currentCopy = useRef(copy)
  currentCopy.current = copy
  const layoutWait = useRef<{ resolve: () => void; reject: (error: Error) => void } | null>(null)
  const handleReady = useCallback((ready: boolean) => {
    setPrintReady(ready)
    if (ready) setLayoutError(null)
    if (ready) { layoutWait.current?.resolve(); layoutWait.current = null }
  }, [])
  const handleLayoutError = useCallback((message: string) => {
    setLayoutError(message)
    layoutWait.current?.reject(new Error(message)); layoutWait.current = null
  }, [])
  useEffect(() => { active.current = true; return () => { active.current = false; layoutWait.current?.reject(new Error('출력 화면이 닫혔습니다.')); layoutWait.current = null } }, [])
  const [printError, setPrintError] = useState<{ message: string; correlationId: string | null } | null>(null)

  useEffect(() => setStatement(statementQuery.data), [statementQuery.data])

  // The owner confirmed the legacy storage copy is kept by the supplier.
  useDocumentFilename(statement ? purchaseStatementFilename([statement], copy === 'shipping' ? '출고용' : '매입처용') : null)

  const print = async (format: 'pdf' | 'print') => {
    if (!isSupplier || !requestContext || !requestId || printInFlight.current || !printReady) return
    if (pendingPrint.current && (pendingPrint.current.copy !== copy || pendingPrint.current.format !== format)) return
    printInFlight.current = true
    pendingPrint.current ??= { copy, format, key: crypto.randomUUID() }
    setPendingFormat(format)
    setPrinting(true)
    setPrintError(null)
    let historyRecorded = false
    try {
      const response = await printPurchaseStatement(requestContext, requestId, {
        outputFormat: format,
        printReason: copyLabel,
        idempotencyKey: pendingPrint.current.key,
      })
      historyRecorded = true
      if (!active.current) return
      const prepared = new Promise<void>((resolve, reject) => { layoutWait.current = { resolve, reject } })
      flushSync(() => { setStatement(response.data); setPrintReady(false); setLayoutGeneration(value => value + 1) })
      await prepared
      if (!active.current) return
      if (currentCopy.current !== copy) throw new Error('출력 용도가 변경되었습니다. 선택한 용도로 다시 시도해 주세요.')
      const pages = Array.from(printRegion.current?.querySelectorAll<HTMLElement>('.supplier-statement-print-page') ?? [])
      if (!pages.length || pages.some(page => {
        const box = page.getBoundingClientRect()
        return box.width <= 0 || box.height <= 0
      })) throw new Error('출력할 페이지가 준비되지 않았습니다. 다시 준비해 주세요.')
      pendingPrint.current = null
      setPendingFormat(null)
      printNamedStatement(purchaseStatementFilename([response.data], copy === 'shipping' ? '출고용' : '매입처용'))
    } catch (caught) {
      if (!active.current) return
      setPrintError({
        message: caught instanceof ApiError ? caught.message : historyRecorded
          ? '출력 페이지를 준비하지 못했습니다. 다시 준비해 주세요.'
          : '거래명세서 출력 이력을 기록하지 못했습니다.',
        correlationId: caught instanceof ApiError ? caught.correlationId ?? null : null,
      })
    } finally {
      printInFlight.current = false
      if (active.current) setPrinting(false)
    }
  }

  if (!statement && (statementQuery.loading || statementQuery.error)) {
    return (
      <main className="supplier-page supplier-vehicle-statement-page">
        <SupplierTopbar back onBack={() => navigate(requestId ? `/purchase-requests/${requestId}` : '/purchase-requests')} title={isSupplier ? '거래명세서 인쇄' : '거래명세서 보기'} />
        <div className="supplier-vehicle-statement-body">
          <QueryState
            correlationId={statementQuery.correlationId}
            error={statementQuery.error}
            loading={statementQuery.loading}
            onRetry={() => void statementQuery.reload()}
          />
        </div>
      </main>
    )
  }

  if (!statement) return null

  return (
    <main className="supplier-page supplier-vehicle-statement-page">
      <SupplierTopbar
        back
        onBack={() => navigate(requestId ? `/purchase-requests/${requestId}` : '/purchase-requests')}
        subtitle={`${statement.supplierNameSnapshot} → ${statement.deliveryLocationNameSnapshot ?? statement.buyerLegalNameSnapshot}`}
        title={isSupplier ? '거래명세서 인쇄' : '거래명세서 보기'}
      />
      <section className="supplier-statement-print-toolbar no-print">
        {isSupplier ? (
          <>
            <div><strong>{statement.statementStatus === 'final' ? `${copyLabel}의 전체 페이지를 출력합니다` : '출고 확정 전 미리보기입니다'}</strong><span>{statement.statementStatus === 'final' ? '출고완료 당시 저장된 거래명세서를 재인쇄합니다.' : '인쇄해도 미리보기 표시가 유지됩니다. 출고완료 후 최종 거래명세서가 발행됩니다.'}</span></div>
            <span className="supplier-print-format">A4 · 세로</span>
            <button className="supplier-print-action" disabled={printing || !printReady || pendingFormat === 'print'} onClick={() => void print('pdf')} type="button">PDF 저장</button>
            <button className="supplier-print-action" disabled={printing || !printReady || pendingFormat === 'pdf'} onClick={() => void print('print')} type="button">{printing ? '출력 준비 중…' : '인쇄'}</button>
          </>
        ) : (
          <div><strong>거래명세서 조회 전용</strong><span>관리자는 내용을 확인할 수 있지만 출력 이력을 생성할 수 없습니다.</span></div>
        )}
      </section>
      {isSupplier && printError && <div className="supplier-statement-print-error no-print"><QueryState correlationId={printError.correlationId} error={printError.message} loading={false} /></div>}
      {layoutError && <div className="no-print" role="alert"><p>{layoutError}</p><button type="button" disabled={printing} onClick={() => { setLayoutError(null); setLayoutGeneration(value => value + 1) }}>출력 다시 준비</button></div>}
      {pendingFormat && !printing && printError && <p className="no-print">선택한 용도와 출력 방식으로 다시 시도해 주세요. 확인 전에는 다른 용도로 변경할 수 없습니다.</p>}
      <nav aria-label="거래명세서 용도" className="supplier-statement-tabs no-print">
        {(['storage', 'shipping'] as const).map(value => <button aria-pressed={copy === value} className={copy === value ? 'active' : ''} disabled={printing || pendingFormat != null} key={value} type="button" onClick={() => { const next = new URLSearchParams(params); next.set('copy', value); setParams(next); setPrintReady(false) }}>{value === 'shipping' ? '출고용' : '거래처 보관용'}</button>)}
      </nav>
      <section ref={printRegion} aria-label="거래명세서 인쇄 미리보기" className="supplier-vehicle-statement-body">
        <TradeStatementPages key={layoutGeneration} copyLabel={copyLabel} mode="vehicle_receipt" preview={statement.statementStatus !== 'final'} statements={[statement]} onReady={handleReady} onLayoutError={handleLayoutError} />
      </section>
    </main>
  )
}
