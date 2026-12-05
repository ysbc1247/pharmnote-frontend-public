import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import type { InternalSupplyStatement } from '../../api/types'
import { useApiQuery } from '../../api/useApiQuery'
import { QueryState } from '../../shared/QueryState'
import { formatCurrency, formatDate, formatNumber, formatRegistrationNumber } from '../../shared/format'
import { statementPackagingLabel } from '../../shared/statementPackaging'
import { useDialogFocus } from '../../shared/useDialogFocus'
import { printNamedStatement, useDocumentFilename } from '../../shared/statementOutput'
import { tradeStatementFilename } from '../../shared/tradeStatementFilename'
import '../../styles/internal-supply-statement.css'

export function InternalSupplyStatementDrawer({ requestId, onClose }: { requestId: string; onClose: () => void }) {
  const query = useApiQuery<InternalSupplyStatement>(`/api/v1/internal-supplies/${requestId}/statement`)
  const focus = useDialogFocus<HTMLDivElement>({ onDismiss: onClose })
  const statement = !query.loading && !query.error ? query.data : null
  const filename = statement ? tradeStatementFilename([{
    date: statement.statementDate, kind: 'internal_supply', seller: statement.sellerName, buyer: statement.buyerName,
    preview: ['draft', 'preview'].includes(statement.status), cancelled: ['reversed', 'cancelled'].includes(statement.status),
  }], '담당자용') : null
  useDocumentFilename(filename)
  useEffect(() => {
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = previousOverflow }
  }, [])

  return createPortal(<div className="central-statement-overlay">
    <div {...focus} className="central-statement-drawer" role="dialog" aria-modal="true" aria-labelledby="central-statement-title">
      <header><h2 id="central-statement-title">거래명세서{statement && ` ${statement.statementNo}`}</h2><button type="button" className="secondary-button" aria-label="거래명세서 닫기" onClick={onClose}><span aria-hidden="true">×</span></button></header>
      <div className="central-statement-content">
        <QueryState loading={query.loading} error={query.error} correlationId={query.correlationId} onRetry={() => void query.reload()} empty={!statement} emptyTitle="발행된 거래명세서가 없습니다." emptyDescription="출고 처리 상태를 확인한 뒤 다시 조회해 주세요." />
        {statement && <article className="central-statement-paper" data-screen="ADM-ISH-006">
          <header><div><h3>거래명세서</h3><p>{statement.statementNo}</p></div><span>{statement.status === 'reversed' ? '취소' : '발행 완료'}</span></header>
          <dl className="central-statement-parties">
            <div><dt>공급자</dt><dd>{statement.sellerName}<small>{formatRegistrationNumber(statement.sellerRegistrationNoSnapshot)}</small></dd></div>
            <div><dt>공급받는 자</dt><dd>{statement.buyerName}<small>{formatRegistrationNumber(statement.buyerRegistrationNoSnapshot)}</small></dd></div>
            <div><dt>거래일</dt><dd>{formatDate(statement.statementDate)}</dd></div>
            <div><dt>담당자</dt><dd>{statement.responsibleUserName ?? '기록 없음'}</dd></div>
          </dl>
          <div className="central-statement-table-wrap"><table aria-label="중앙창고 출고 명세 품목"><thead><tr><th scope="col">품목</th><th scope="col">수량</th><th scope="col">단가</th><th scope="col">금액</th></tr></thead><tbody>{statement.lines.map(line => <tr key={line.lineNo}>
            <td><strong>{line.productName}</strong>{line.variantName && <small>{line.variantName}</small>}<small>포장입력 {statementPackagingLabel(line)}{line.baseUnitsPerPackSnapshot != null && ` · ${formatNumber(line.baseUnitsPerPackSnapshot)} ${line.unitCode}`}</small></td>
            <td>{formatNumber(line.quantity)} {line.unitCode}</td><td>{new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 4 }).format(line.unitPrice)}</td><td>{formatNumber(line.amount)}</td>
          </tr>)}</tbody></table></div>
          <dl className="central-statement-totals">
            <div><dt>공급가액</dt><dd>{statement.supplyAmount == null ? '기록 없음' : formatCurrency(statement.supplyAmount)}</dd></div>
            <div><dt>부가세</dt><dd>{statement.vatAmount == null ? '기록 없음' : formatCurrency(statement.vatAmount)}</dd></div>
            <div className="total"><dt>합계</dt><dd>{formatCurrency(statement.totalAmount)}</dd></div>
            <div><dt>이전 내부미수금</dt><dd>{statement.previousReceivableBalance == null ? '기록 없음' : formatCurrency(statement.previousReceivableBalance)}</dd></div>
            <div><dt>현재 내부미수금</dt><dd>{statement.currentReceivableBalance == null ? '기록 없음' : formatCurrency(statement.currentReceivableBalance)}</dd></div>
          </dl>
        </article>}
        {statement && <p className="central-statement-note">발행 시 저장된 거래 내역입니다. 저장되지 않은 과거 포장 정보와 잔액은 ‘기록 없음’으로 표시합니다.</p>}
      </div>
      <footer><button type="button" className="secondary-button" onClick={onClose}>닫기</button><button type="button" className="primary-button" disabled={!statement} onClick={() => { if (filename) printNamedStatement(filename) }}>인쇄</button></footer>
    </div>
  </div>, document.body)
}
