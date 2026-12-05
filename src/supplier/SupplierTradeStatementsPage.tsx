import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useState } from 'react'
import type { CourierRequest, PurchaseStatement } from '../api/types'
import { useApiQuery } from '../api/useApiQuery'
import { QueryState } from '../shared/QueryState'
import { displayCourierRequestNumber } from '../shared/courierRequestNumber'
import { SupplierTopbar } from './SupplierShell'
import { TradeStatementDocument } from './TradeStatementDocument'
import { TradeStatementPages } from './TradeStatementPages'
import { printNamedStatement, purchaseStatementFilename, useDocumentFilename } from '../shared/statementOutput'

type StatementKind = 'external_purchase' | 'internal_supply' | 'account_sale'
const statementLabels: Record<StatementKind, string> = {
  external_purchase: '외부매입 거래명세서',
  internal_supply: '내부공급 거래명세서',
  account_sale: '약국매출 거래명세서',
}

export function SupplierTradeStatementsPage() {
  const { requestId } = useParams()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const requestQuery = useApiQuery<CourierRequest>(
    requestId ? `/api/v1/courier-requests/${encodeURIComponent(requestId)}` : null,
  )
  const request = requestQuery.data
  const combined = request?.fulfillmentSourceType === 'external_supplier'
  const [printReady, setPrintReady] = useState(false)
  const final = request?.status === 'completed'
  const canPreview = request?.status === 'requested' || request?.status === 'in_review'
  const kinds: StatementKind[] = request?.fulfillmentSourceType === 'tenant_central'
    ? ['internal_supply', 'account_sale']
    : request?.fulfillmentSourceType === 'external_supplier'
      ? ['external_purchase', 'account_sale']
      : request?.fulfillmentSourceType === 'vehicle' ? ['account_sale'] : []
  const requestedKind = searchParams.get('type') as StatementKind | null
  const kind = requestedKind && kinds.includes(requestedKind) ? requestedKind : kinds[0]
  const statementsQuery = useApiQuery<PurchaseStatement[]>(
    request && kinds.length > 0 && (final || canPreview)
      ? `/api/v1/courier-requests/${encodeURIComponent(request.id)}/trade-statements${final ? '' : '/preview'}`
      : null,
  )
  const statement = statementsQuery.data?.find((item) => item.statementTypeCode === kind
    && (!final || item.statementStatus === 'final'))
  const documents = kinds.flatMap(type => {
    const item = statementsQuery.data?.find(item => item.statementTypeCode === type && (!final || item.statementStatus === 'final'))
    return item ? [item] : []
  })
  const available = combined ? documents.length === 2 : Boolean(statement)
  const loading = requestQuery.loading || statementsQuery.loading
  const error = requestQuery.error ?? statementsQuery.error
  const outputDocuments = combined ? documents : statement ? [statement] : []
  const outputFilename = available && !loading && !error
    ? purchaseStatementFilename(outputDocuments, kind === 'account_sale' ? '약국용' : '담당자용') : null
  useDocumentFilename(outputFilename)
  const print = () => { if (outputFilename) printNamedStatement(outputFilename) }
  const selectKind = (next: StatementKind) => {
    const nextParams = new URLSearchParams(searchParams)
    nextParams.set('type', next)
    setSearchParams(nextParams)
  }
  const returnToRequest = () => {
    const nextParams = new URLSearchParams(searchParams)
    nextParams.delete('type')
    nextParams.delete('preview')
    navigate({ pathname: requestId ? `/courier/${requestId}` : '/courier', search: nextParams.toString() })
  }

  return (
    <main className="supplier-page supplier-statement-page">
      <SupplierTopbar back onBack={returnToRequest}
        subtitle={`${displayCourierRequestNumber(request?.requestNo)} · ${request?.accountName ?? request?.recipientName ?? '약국'} 직배송`}
        title={combined ? '거래명세서 함께 출력' : final ? (kind ? statementLabels[kind] : '거래명세서') : '거래명세서 미리보기'} />
      <div className="supplier-statement-body">
        {!combined && <nav aria-label="거래명세서 종류" className="supplier-statement-tabs">
          {kinds.map((item) => <button aria-pressed={item === kind} className={item === kind ? 'active' : ''} key={item} onClick={() => selectKind(item)} type="button">{statementLabels[item]}</button>)}
        </nav>}
        {!final && canPreview && <p className="supplier-warning-note supplier-statement-preview-note"><b>미리보기 · 초안</b> · 출고완료 전에는 최종 문서가 아닙니다. 출고완료 시점에 당사자와 금액이 확정됩니다.</p>}
        <QueryState
          correlationId={requestQuery.error ? requestQuery.correlationId : statementsQuery.correlationId}
          empty={!loading && !available}
          emptyDescription={final ? '확정 문서를 다시 불러오거나 관리자에게 문의해 주세요.' : '이 요청의 거래명세서를 확인할 수 없습니다.'}
          emptyTitle={final ? '확정 거래명세서가 없습니다' : '거래명세서가 없습니다'}
          error={error}
          loading={loading}
          onRetry={() => void Promise.all([requestQuery.reload(), statementsQuery.reload()])}
        />
        {available && !loading && !error && (combined ? <>
          <p className="supplier-info-note supplier-statement-role">외부매입 → 약국매출 순서로 출력합니다. 각 문서의 거래 당사자와 금액을 확인해 주세요.</p>
          <TradeStatementPages combine statements={documents} mode="courier" preview={!final} onReady={setPrintReady} />
          <div className="supplier-statement-actions no-print"><button disabled={!printReady} className="supplier-secondary" onClick={print} type="button">PDF 저장</button><button disabled={!printReady} className="supplier-primary" onClick={print} type="button">인쇄</button></div>
        </> : statement && <>
          <p className="supplier-info-note supplier-statement-role">공급자 <b>{statement.supplierNameSnapshot}</b> → 공급받는 자 <b>{statement.buyerLegalNameSnapshot}</b> · {kind === 'internal_supply' ? '내부 출고단가' : kind === 'external_purchase' ? '최종 매입 낱개단가' : '담당자가 확정한 실제 약국 판매단가'}를 표시합니다.</p>
          <div className="supplier-statement-stage">
            <TradeStatementDocument mode={request?.fulfillmentSourceType === 'tenant_central' ? 'central_courier' : 'courier'} preview={!final} statement={statement} />
          </div>
          <div className="supplier-statement-actions no-print"><button className="supplier-secondary" onClick={print} type="button">PDF 저장</button><button className="supplier-primary" onClick={print} type="button">인쇄</button></div>
        </>)}
      </div>
    </main>
  )
}
