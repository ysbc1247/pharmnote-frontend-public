import { useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { api, ApiError } from '../../api/client'
import type {
  BulkCreateSuppliersRequest,
  BulkSupplierProductRequest,
  BulkSupplierRequest,
  BulkSuppliersCreateResponse,
} from '../../api/generated'
import type { Product } from '../../api/types'
import { useAuth } from '../../auth/authContextState'

interface MappingDraft {
  key: string
  productId: string
  supplierProductCode: string
  supplierProductName: string
  courierDirectEnabled: boolean
  purchaseBaseUnitPrice: string
  priceEffectiveFrom: string
}

interface SupplierDraft {
  key: string
  code: string
  name: string
  businessRegistrationNumber: string
  contactName: string
  phone: string
  email: string
  address: string
  courierDirectEnabled: boolean
  notes: string
  products: MappingDraft[]
}

interface SupplierBulkWorkspaceProps {
  products: Product[]
  onClose: () => void
  onReload: () => Promise<void>
}

interface SupplierIssue {
  path: string
  message: string
}

export function SupplierBulkWorkspace({ products, onClose, onReload }: SupplierBulkWorkspaceProps) {
  const { requestContext } = useAuth()
  const [suppliers, setSuppliers] = useState<SupplierDraft[]>([newSupplier(), newSupplier()])
  const [changeReason, setChangeReason] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [correlationId, setCorrelationId] = useState<string | null>(null)
  const [result, setResult] = useState<BulkSuppliersCreateResponse | null>(null)
  const issues = useMemo(() => validateSuppliers(suppliers), [suppliers])
  const issuePaths = useMemo(() => new Set(issues.map((issue) => issue.path)), [issues])
  const mappingCount = suppliers.reduce((sum, supplier) => sum + supplier.products.length, 0)
  const priceCount = suppliers.reduce((sum, supplier) => sum + supplier.products.filter((mapping) => mapping.purchaseBaseUnitPrice !== '').length, 0)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!requestContext || issues.length > 0 || !changeReason.trim()) return
    setSaving(true)
    setError(null)
    setCorrelationId(null)
    try {
      const body: BulkCreateSuppliersRequest = {
        changeReason: changeReason.trim(),
        suppliers: suppliers.map(toSupplierRequest),
      }
      const response = await api.post<BulkSuppliersCreateResponse, BulkCreateSuppliersRequest>('/api/v1/suppliers/bulk', requestContext, body)
      setResult(response.data)
      await onReload()
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : '매입처를 일괄 등록하지 못했습니다.')
      setCorrelationId(caught instanceof ApiError ? caught.correlationId ?? null : null)
    } finally {
      setSaving(false)
    }
  }

  if (result) {
    return <section className="bulk-success panel" aria-live="polite">
      <div className="bulk-success-mark" aria-hidden="true">✓</div>
      <div><p className="eyebrow">등록 완료</p><h2>매입처와 취급 상품을 함께 저장했습니다.</h2><p>매입처별 상품 연결과 시작 매입가가 같은 작업으로 반영되었습니다.</p></div>
      <dl className="bulk-result-grid"><div><dt>매입처</dt><dd>{result.createdSupplierCount ?? 0}개</dd></div><div><dt>취급 상품</dt><dd>{result.createdMappingCount ?? 0}개</dd></div><div><dt>시작 매입가</dt><dd>{result.createdPriceCount ?? 0}개</dd></div></dl>
      <div className="form-actions"><button className="secondary-button" onClick={() => { setResult(null); setSuppliers([newSupplier(), newSupplier()]); setChangeReason('') }} type="button">다른 매입처 계속 등록</button><button className="primary-button" onClick={onClose} type="button">매입처 목록에서 확인</button></div>
    </section>
  }

  return <form className="bulk-workspace supplier-bulk-workspace" onSubmit={submit}>
    <header className="bulk-workspace-heading panel"><div><p className="eyebrow">매입처 대량 등록</p><h2>연락처와 취급 상품, 시작 매입가를 한 번에</h2><p>매입처만 먼저 등록하거나 우리 상품을 바로 연결할 수 있습니다. 매입가는 최소 재고단위 1개 기준으로 입력하세요.</p></div><button className="text-button" onClick={onClose} type="button">대량 등록 닫기</button></header>
    <div className="bulk-layout">
      <div className="bulk-editor-stack">
        <section className="bulk-section-heading"><div><span className="step-number">1</span><div><h3>매입처 정보 입력</h3><p>행을 복제하면 같은 담당자·주소를 가진 지점을 빠르게 만들 수 있습니다.</p></div></div><button className="secondary-button" onClick={() => setSuppliers((current) => [...current, newSupplier()])} type="button">+ 매입처 추가</button></section>
        {suppliers.map((supplier, supplierIndex) => <article className="bulk-supplier panel" key={supplier.key}>
          <div className="bulk-family-heading"><div><span>매입처 {supplierIndex + 1}</span><strong>{supplier.name.trim() || '매입처명을 입력하세요'}</strong></div><div className="row-actions"><button className="text-button" onClick={() => setSuppliers((current) => [...current, duplicateSupplier(supplier)])} type="button">복제</button><button className="text-button danger" disabled={suppliers.length === 1} onClick={() => setSuppliers((current) => current.filter((item) => item.key !== supplier.key))} type="button">제거</button></div></div>
          <div className="bulk-supplier-fields">
            <Field invalid={issuePaths.has(`supplier:${supplier.key}:code`)} label="매입처 코드"><input aria-invalid={issuePaths.has(`supplier:${supplier.key}:code`)} maxLength={50} onChange={(event) => updateSupplier(supplier.key, { code: event.target.value })} required value={supplier.code} /></Field>
            <Field invalid={issuePaths.has(`supplier:${supplier.key}:name`)} label="매입처명"><input aria-invalid={issuePaths.has(`supplier:${supplier.key}:name`)} maxLength={120} onChange={(event) => updateSupplier(supplier.key, { name: event.target.value })} required value={supplier.name} /></Field>
            <Field label="사업자 등록번호"><input maxLength={30} onChange={(event) => updateSupplier(supplier.key, { businessRegistrationNumber: event.target.value })} value={supplier.businessRegistrationNumber} /></Field>
            <Field label="담당자"><input maxLength={100} onChange={(event) => updateSupplier(supplier.key, { contactName: event.target.value })} value={supplier.contactName} /></Field>
            <Field label="연락처"><input maxLength={30} onChange={(event) => updateSupplier(supplier.key, { phone: event.target.value })} value={supplier.phone} /></Field>
            <Field invalid={issuePaths.has(`supplier:${supplier.key}:email`)} label="이메일"><input aria-invalid={issuePaths.has(`supplier:${supplier.key}:email`)} maxLength={255} onChange={(event) => updateSupplier(supplier.key, { email: event.target.value })} type="email" value={supplier.email} /></Field>
            <Field label="주소"><input maxLength={500} onChange={(event) => updateSupplier(supplier.key, { address: event.target.value })} value={supplier.address} /></Field>
            <label className="checkbox-field"><input checked={supplier.courierDirectEnabled} onChange={(event) => updateSupplier(supplier.key, { courierDirectEnabled: event.target.checked, products: supplier.products.map((mapping) => ({ ...mapping, courierDirectEnabled: event.target.checked && mapping.courierDirectEnabled })) })} type="checkbox" />매입처 직송 사용</label>
            <label className="bulk-wide-field"><span>운영 메모</span><textarea maxLength={2000} onChange={(event) => updateSupplier(supplier.key, { notes: event.target.value })} placeholder="선택 입력 · 거래 조건이나 운영상 주의사항" rows={2} value={supplier.notes} /></label>
          </div>
          <div className="supplier-mapping-editor">
            <div className="variant-editor-heading"><div><strong>취급 상품과 시작 매입가</strong><small>선택 사항 · 상품별 매입처 코드와 이름을 따로 둘 수 있습니다.</small></div><button className="text-button" onClick={() => updateSupplier(supplier.key, { products: [...supplier.products, newMapping()] })} type="button">+ 취급 상품 연결</button></div>
            {supplier.products.length === 0 ? <p className="bulk-empty-hint">취급 상품은 매입처 등록 후에도 추가할 수 있습니다.</p> : supplier.products.map((mapping, mappingIndex) => <div className="supplier-mapping-row" key={mapping.key}>
              <div className="variant-row-index">{mappingIndex + 1}</div>
              <Field invalid={issuePaths.has(`mapping:${mapping.key}:product`)} label="우리 상품"><select aria-invalid={issuePaths.has(`mapping:${mapping.key}:product`)} onChange={(event) => updateMapping(supplier, mapping.key, { productId: event.target.value })} required value={mapping.productId}><option value="">상품 선택</option>{products.map((product) => <option key={product.id} value={product.id}>{product.code ? `${product.code} · ` : ''}{product.name}</option>)}</select></Field>
              <Field label="매입처 상품 코드"><input maxLength={100} onChange={(event) => updateMapping(supplier, mapping.key, { supplierProductCode: event.target.value })} value={mapping.supplierProductCode} /></Field>
              <Field label="매입처 상품명"><input maxLength={180} onChange={(event) => updateMapping(supplier, mapping.key, { supplierProductName: event.target.value })} value={mapping.supplierProductName} /></Field>
              <Field invalid={issuePaths.has(`mapping:${mapping.key}:price`)} label="최소 단위당 매입가"><input aria-invalid={issuePaths.has(`mapping:${mapping.key}:price`)} min="0" onChange={(event) => updateMapping(supplier, mapping.key, { purchaseBaseUnitPrice: event.target.value })} placeholder="나중에 등록 가능" type="number" value={mapping.purchaseBaseUnitPrice} /></Field>
              <Field label="적용일"><input disabled={mapping.purchaseBaseUnitPrice === ''} onChange={(event) => updateMapping(supplier, mapping.key, { priceEffectiveFrom: event.target.value })} type="date" value={mapping.priceEffectiveFrom} /></Field>
              <label className="checkbox-field"><input checked={mapping.courierDirectEnabled} disabled={!supplier.courierDirectEnabled} onChange={(event) => updateMapping(supplier, mapping.key, { courierDirectEnabled: event.target.checked })} type="checkbox" />이 상품 직송</label>
              <button aria-label={`취급 상품 ${mappingIndex + 1} 제거`} className="icon-row-button danger" onClick={() => updateSupplier(supplier.key, { products: supplier.products.filter((item) => item.key !== mapping.key) })} type="button">×</button>
            </div>)}
          </div>
        </article>)}
      </div>
      <aside className="bulk-review panel"><p className="eyebrow">등록 전 확인</p><h3>이번 작업 요약</h3><dl><div><dt>매입처</dt><dd>{suppliers.length}/50개</dd></div><div><dt>취급 상품</dt><dd>{mappingCount}개</dd></div><div><dt>시작 매입가</dt><dd>{priceCount}개</dd></div></dl><label>등록 사유<textarea maxLength={500} onChange={(event) => setChangeReason(event.target.value)} placeholder="예: 신규 공급 계약 일괄 반영" required rows={3} value={changeReason} /></label>{issues.length > 0 ? <div className="bulk-issues" role="alert"><strong>{issues.length}개 항목을 확인해 주세요.</strong><ul>{issues.slice(0, 8).map((issue) => <li key={`${issue.path}-${issue.message}`}>{issue.message}</li>)}</ul></div> : <div className="bulk-ready">모든 필수 항목이 준비되었습니다.</div>}{error && <div className="form-error">{error}{correlationId && <small>문의 코드: {correlationId}</small>}</div>}<button className="primary-button bulk-submit" disabled={saving || issues.length > 0 || !changeReason.trim()} type="submit">{saving ? '전체 등록 중…' : `${suppliers.length}개 매입처 한 번에 등록`}</button><small>오류가 있는 매입처가 하나라도 있으면 전체 작업이 반영되지 않습니다.</small></aside>
    </div>
  </form>

  function updateSupplier(key: string, patch: Partial<SupplierDraft>) {
    setSuppliers((current) => current.map((supplier) => supplier.key === key ? { ...supplier, ...patch } : supplier))
  }

  function updateMapping(supplier: SupplierDraft, key: string, patch: Partial<MappingDraft>) {
    updateSupplier(supplier.key, { products: supplier.products.map((mapping) => mapping.key === key ? { ...mapping, ...patch } : mapping) })
  }
}

function Field({ label, invalid = false, children }: { label: string; invalid?: boolean; children: ReactNode }) {
  return <label className={invalid ? 'invalid' : undefined}><span>{label}</span>{children}</label>
}

function toSupplierRequest(supplier: SupplierDraft): BulkSupplierRequest {
  return {
    clientKey: supplier.key,
    code: supplier.code.trim(),
    name: supplier.name.trim(),
    businessRegistrationNumber: textOrNull(supplier.businessRegistrationNumber),
    contactName: textOrNull(supplier.contactName),
    phone: textOrNull(supplier.phone),
    email: textOrNull(supplier.email),
    address: textOrNull(supplier.address),
    courierDirectEnabled: supplier.courierDirectEnabled,
    notes: textOrNull(supplier.notes),
    supplierUserId: null,
    products: supplier.products.map((mapping): BulkSupplierProductRequest => ({
      productId: mapping.productId,
      supplierProductCode: textOrNull(mapping.supplierProductCode),
      supplierProductName: textOrNull(mapping.supplierProductName),
      courierDirectEnabled: mapping.courierDirectEnabled,
      purchaseBaseUnitPrice: mapping.purchaseBaseUnitPrice === '' ? null : Number(mapping.purchaseBaseUnitPrice),
      priceEffectiveFrom: mapping.purchaseBaseUnitPrice === '' ? null : mapping.priceEffectiveFrom,
    })),
  }
}

function validateSuppliers(suppliers: SupplierDraft[]): SupplierIssue[] {
  const issues: SupplierIssue[] = []
  if (suppliers.length === 0) issues.push({ path: 'suppliers', message: '매입처를 1개 이상 추가해 주세요.' })
  if (suppliers.length > 50) issues.push({ path: 'suppliers', message: '한 번에 등록할 수 있는 매입처는 50개까지입니다.' })
  const codes = suppliers.map((supplier) => supplier.code.trim()).filter(Boolean)
  if (new Set(codes).size !== codes.length) issues.push({ path: 'supplier:codes', message: '매입처 코드가 중복되었습니다.' })
  suppliers.forEach((supplier, index) => {
    if (!supplier.code.trim()) issues.push({ path: `supplier:${supplier.key}:code`, message: `매입처 ${index + 1}의 코드를 입력해 주세요.` })
    if (!supplier.name.trim()) issues.push({ path: `supplier:${supplier.key}:name`, message: `매입처 ${index + 1}의 이름을 입력해 주세요.` })
    if (supplier.email && !/^\S+@\S+\.\S+$/.test(supplier.email)) issues.push({ path: `supplier:${supplier.key}:email`, message: `${supplier.name || `매입처 ${index + 1}`}의 이메일 형식을 확인해 주세요.` })
    const productIds = supplier.products.map((mapping) => mapping.productId).filter(Boolean)
    if (new Set(productIds).size !== productIds.length) issues.push({ path: `supplier:${supplier.key}:products`, message: `${supplier.name || `매입처 ${index + 1}`}에 같은 상품이 두 번 연결되었습니다.` })
    supplier.products.forEach((mapping, mappingIndex) => {
      if (!mapping.productId) issues.push({ path: `mapping:${mapping.key}:product`, message: `${supplier.name || `매입처 ${index + 1}`}의 취급 상품 ${mappingIndex + 1}을 선택해 주세요.` })
      if (mapping.purchaseBaseUnitPrice !== '' && Number(mapping.purchaseBaseUnitPrice) < 0) issues.push({ path: `mapping:${mapping.key}:price`, message: `${supplier.name || `매입처 ${index + 1}`}의 매입가를 확인해 주세요.` })
    })
  })
  return issues
}

function newSupplier(): SupplierDraft {
  return { key: newKey(), code: '', name: '', businessRegistrationNumber: '', contactName: '', phone: '', email: '', address: '', courierDirectEnabled: false, notes: '', products: [] }
}

function newMapping(): MappingDraft {
  return { key: newKey(), productId: '', supplierProductCode: '', supplierProductName: '', courierDirectEnabled: false, purchaseBaseUnitPrice: '', priceEffectiveFrom: localToday() }
}

function duplicateSupplier(source: SupplierDraft): SupplierDraft {
  return { ...source, key: newKey(), code: '', name: `${source.name} 복사`, products: source.products.map((mapping) => ({ ...mapping, key: newKey(), supplierProductCode: '' })) }
}

function newKey() {
  return crypto.randomUUID()
}

function textOrNull(value: string) {
  return value.trim() || null
}

function localToday() {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}
