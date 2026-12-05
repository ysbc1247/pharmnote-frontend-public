import type { PurchaseStatement, PurchaseStatementLine } from '../api/types'
import { formatNumber, formatRegistrationNumber } from '../shared/format'
import { statementPackagingLabel } from '../shared/statementPackaging'
import '../styles/statement-snapshots.css'

export type TradeStatementMode = 'vehicle_receipt' | 'courier' | 'central_courier'

interface TradeStatementDocumentProps {
  copyLabel?: '거래처 보관용' | '출고용'
  mode: TradeStatementMode
  preview?: boolean
  statement: PurchaseStatement
  pageLines?: PurchaseStatementLine[]
  showTotals?: boolean
  pageNumber?: number
  pageCount?: number
}

export function TradeStatementDocument({
  copyLabel,
  mode,
  preview = false,
  statement,
  pageLines,
  showTotals = true,
  pageNumber,
  pageCount,
}: TradeStatementDocumentProps) {
  const purchase = statement.statementTypeCode === 'external_purchase'
  const internal = statement.statementTypeCode === 'internal_supply'
  const allRows = statement.lines.filter((line) => line.lineType !== 'bonus')
  const rows = pageLines ?? allRows
  const vehicleReceipt = mode === 'vehicle_receipt'
  const totalQuantity = allRows.reduce((total, line) => total + line.quantityBase, 0)
  const blankRowCount = vehicleReceipt ? 7 : mode === 'courier' ? 1 : 6
  const remark = vehicleReceipt
    ? ''
    : mode === 'central_courier'
      ? '중앙창고에서 약국 직배송 · 차량 재고 변동 없음'
      : purchase
      ? '약국 직배송 · 차량 경유 없음 · 상류 외부매입'
      : `매입처 물류 수행 · 공급자는 ${statement.supplierNameSnapshot}`

  return (
    <article className="supplier-trade-statement">
      <header className="supplier-statement-letterhead">
        <img alt="팜노트" src="/pharmnote-lockup.svg" />
        <h1>거래명세서</h1>
      </header>
      <div className="supplier-statement-meta">
        <span>{statement.statementDate.replaceAll('-', '')}</span>
        {!preview && <span>{statement.statementNo}</span>}
        <strong>({vehicleReceipt ? copyLabel : internal ? '내부공급' : purchase ? '외부매입' : '약국매출'})</strong>
      </div>
      <table className="supplier-party-table">
        <colgroup>
          <col className="party-label" /><col className="party-key" /><col /><col className="party-representative-key" /><col className="party-representative-value" />
          <col className="party-label" /><col className="party-key" /><col /><col className="party-representative-key" /><col className="party-representative-value" />
        </colgroup>
        <tbody>{([0, 1, 2, 3] as const).map(row => <tr key={row}>
        <PartyBlock
          address={statement.supplierAddressSnapshot}
          businessItem={statement.supplierBusinessItemSnapshot}
          businessType={statement.supplierBusinessTypeSnapshot}
          row={row}
          label="공급자"
          legalName={statement.supplierNameSnapshot}
          registrationNo={statement.supplierRegistrationNoSnapshot}
          representative={statement.supplierRepresentativeNameSnapshot}
        />
        <PartyBlock
          address={statement.buyerAddressSnapshot}
          businessItem={statement.buyerBusinessItemSnapshot}
          businessType={statement.buyerBusinessTypeSnapshot}
          row={row}
          label="공급받는자"
          legalName={statement.buyerLegalNameSnapshot}
          registrationNo={statement.buyerRegistrationNoSnapshot}
          representative={statement.buyerRepresentativeNameSnapshot}
        />
      </tr>)}</tbody></table>
      <table className="supplier-statement-context"><tbody><tr>
        <td className="context-label responsible-label">담당자</td>
        <td className="context-value responsible-value">{statement.responsibleUserNameSnapshot}</td>
        <td className="context-label location-label">{vehicleReceipt ? '납품처' : '배송지'}</td>
        <td className="context-value location-value">{statement.deliveryLocationNameSnapshot ?? statement.buyerAddressSnapshot ?? statement.buyerLegalNameSnapshot}</td>
        <td className="context-label receiver-label">{vehicleReceipt ? '인수자' : '수령인'}</td>
        <td className="context-value receiver-value">{statement.receiverNameSnapshot ?? '—'} (인)</td>
      </tr></tbody></table>
      <table className="supplier-statement-lines">
        <colgroup><col className="no" /><col /><col className="spec" /><col className="pack" /><col className="quantity" /><col className="price" /><col className="amount" /></colgroup>
        <thead><tr><th>번호</th><th>품 명</th><th>규 격</th><th>포장입력</th><th>수 량</th><th>단 가</th><th>금 액</th></tr></thead>
        <tbody>
          {rows.map((line) => <StatementLine compactName={mode === 'courier' && statement.statementTypeCode === 'account_sale'} key={line.id} line={line} />)}
          {showTotals && <>
          {Array.from({ length: blankRowCount }, (_, index) => <tr className="blank" key={`blank-${index}`}><td>&nbsp;</td><td>&nbsp;</td><td>&nbsp;</td><td>&nbsp;</td><td>&nbsp;</td><td>&nbsp;</td><td>&nbsp;</td></tr>)}
          {(purchase || internal) && statement.shippingFee != null && <><tr><th colSpan={6}>상품 정산금액</th><td>{statement.goodsSettlementAmount == null ? '기록 없음' : formatNumber(statement.goodsSettlementAmount)}</td></tr><tr><th colSpan={6}>택배비 (VAT 포함)</th><td>{formatNumber(statement.shippingFee)}</td></tr></>}
          <tr className="tax"><th colSpan={3}>공급가액</th><td colSpan={2}>{formatNumber(statement.supplyAmount)}</td><th>부가세</th><td>{formatNumber(statement.vatAmount)}</td></tr>
          {vehicleReceipt ? (
            <tr className="total vehicle-total"><th colSpan={3}>합계금액</th><td colSpan={2}>(VAT 포함) · 총 수량 {formatNumber(totalQuantity)}개</td><td>&nbsp;</td><td>{formatNumber(statement.totalAmount)}</td></tr>
          ) : (
            <tr className="total"><th colSpan={3}>합계금액</th><td colSpan={3}>(VAT 포함) · 총 수량 {formatNumber(totalQuantity)}개</td><td>{formatNumber(statement.totalAmount)}</td></tr>
          )}
          {vehicleReceipt && <tr className="balance"><th colSpan={6}>현잔고</th><td>{statement.currentPayableBalanceSnapshot == null ? '기록 없음' : formatNumber(statement.currentPayableBalanceSnapshot)}</td></tr>}
          {mode !== 'courier' && <tr className="remark"><th colSpan={3}>비고</th><td colSpan={4}>{remark}</td></tr>}
          </>}
        </tbody>
      </table>
      {showTotals && mode !== 'courier' && <StatementFootnote mode={mode} purchase={purchase} statement={statement} />}
      {showTotals && allRows.some(line => statementPackagingLabel(line) === '기록 없음' || line.baseUnitsPerPackSnapshot == null) && <p className="supplier-statement-footnote">발행 당시 저장되지 않은 포장 정보는 ‘기록 없음’으로 표시합니다.</p>}
      {pageNumber != null && <p className="supplier-statement-page-number">{pageNumber} / {pageCount}</p>}
      {preview && <div className="supplier-statement-watermark"><span>미리보기</span></div>}
    </article>
  )
}

export function TradeStatementCutLine({ label = '절취선 · 2장 출력' }: { label?: string }) {
  return (
    <div className="supplier-statement-cut-line" aria-hidden="true">
      <svg fill="none" height="15" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24" width="15"><circle cx="6" cy="6" r="3" /><circle cx="6" cy="18" r="3" /><path d="M20 4 8.1 15.9M8.1 8.1 20 20" /></svg>
      <span />
      <small>{label}</small>
    </div>
  )
}

function StatementFootnote({ mode, purchase, statement }: { mode: TradeStatementMode; purchase: boolean; statement: PurchaseStatement }) {
  if (mode === 'central_courier') {
    return <p className="supplier-statement-footnote">{statement.statementTypeCode === 'internal_supply'
      ? <>단가는 <b>내부 출고 낱개단가</b>입니다.</>
      : <>단가는 담당자가 확정한 <b>실제 약국 판매단가</b>입니다.</>} 내부공급과 약국매출은 당사자와 가격이 다른 별도 거래명세서입니다. 중앙창고에서 약국으로 바로 배송되어 차량 재고는 변하지 않습니다.</p>
  }
  if (mode === 'vehicle_receipt') {
    return (
      <p className="supplier-statement-footnote">
        공급받는 자는 입고 경로에 따라 확정된 <b>{statement.buyerLegalNameSnapshot}</b>이며, 담당자·납품처·인수자는 별도 행에 표시합니다. 품명은 <b>제품명 / 종류·사이즈</b>, 수량과 단가는 모두 <b>낱개 단위</b>이고 포장입력을 함께 표기합니다. 매입은 양수, <b>반품은 음수 수량·음수 금액</b>으로 표시하며 합계는 순매입금액입니다.
      </p>
    )
  }
  return (
    <p className="supplier-statement-footnote">
      {purchase ? <>단가는 <b>최종 매입 낱개단가</b>입니다.</> : <>단가는 담당자가 요청에서 최종 확인·수정한 <b>실제 약국 판매단가</b>이며 매입처가 변경할 수 없습니다.</>} 외부매입과 약국매출은 당사자와 가격이 다른 별도 거래명세서입니다.
    </p>
  )
}

function PartyBlock({ address, businessItem, businessType, label, legalName, registrationNo, representative, row }: { address: string | null; businessItem: string | null; businessType: string | null; label: string; legalName: string; registrationNo: string | null; representative: string | null; row: 0 | 1 | 2 | 3 }) {
  switch (row) {
    case 0:
      return <><td className="supplier-party-label" rowSpan={4}>{label}</td><td>등록번호</td><td colSpan={3} className="registration">{formatRegistrationNumber(registrationNo)}</td></>
    case 1:
      return <><td>상 호<br />(법인명)</td><td className="legal-name">{legalName}</td><td>성명<br />(대표자)</td><td className="representative">{representative ?? '—'}</td></>
    case 2:
      return <><td>사업장<br />주 소</td><td colSpan={3} className="address">{address ?? '—'}</td></>
    case 3:
      return <><td>업 태</td><td className="business-value">{businessType ?? '—'}</td><td>종 목</td><td className="business-value">{businessItem ?? '—'}</td></>
  }
}

function StatementLine({ line, compactName }: { line: PurchaseStatementLine; compactName: boolean }) {
  const isReturn = line.lineType === 'return' || line.quantityBase < 0 || line.lineAmount < 0
  const name = compactName && line.productNameAbbrSnapshot?.trim() ? line.productNameAbbrSnapshot : line.productNameSnapshot
  return <tr data-statement-product-row className={isReturn ? 'return' : undefined}><td>{line.lineNo}</td><td>{name} / {line.variantNameSnapshot ?? '기본'}{isReturn && <b> [반품]</b>}</td><td>{line.baseUnitsPerPackSnapshot == null ? '기록 없음' : `${formatNumber(line.baseUnitsPerPackSnapshot)} ${line.baseUnitCodeSnapshot}`}</td><td className="pack-input">{statementPackagingLabel(line)}</td><td>{formatNumber(line.quantityBase)}</td><td>{new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 4 }).format(line.baseUnitPriceSnapshot)}</td><td>{formatNumber(line.lineAmount)}</td></tr>
}
