import { useMemo, useState, type ChangeEvent } from 'react'
import readXlsxFile from 'read-excel-file/browser'
import { api, ApiError } from '../../api/client'
import type { Product, ProductFamily, ProductFamilyChildInput, ProductFamilyInput } from '../../api/types'
import { useApiPagedQuery } from '../../api/useApiPagedQuery'
import { useAuth } from '../../auth/authContextState'
import { QueryState } from '../../shared/QueryState'

type Cell = string | number | boolean | Date | null
type Field = 'productCode' | 'productName' | 'familyCode' | 'familyName' | 'familyOrder'
type Mapping = Record<Field, string>

interface ImportRow {
  rowNumber: number
  productCode: string
  productName: string
  familyCode: string
  familyName: string
  familyOrder: number | null
  product: Product | null
  family: ProductFamily | null
  errors: string[]
}

const emptyMapping: Mapping = { productCode: '', productName: '', familyCode: '', familyName: '', familyOrder: '' }
const aliases: Record<Field, string[]> = {
  productCode: ['product_code', '상품코드', '제품코드'],
  productName: ['product_name', '상품명', '제품명'],
  familyCode: ['family_code', '제품군코드'],
  familyName: ['family_name', '제품군명'],
  familyOrder: ['family_display_order', '제품군표시순서', '표시순서'],
}

export function ProductFamilyImportPanel({ products, onReload, onClose }: { products: Product[]; onReload: () => Promise<void>; onClose: () => void }) {
  const { requestContext } = useAuth()
  const familiesQuery = useApiPagedQuery<ProductFamily>('/api/v1/product-families?size=100')
  const [headers, setHeaders] = useState<string[]>([])
  const [sourceRows, setSourceRows] = useState<Cell[][]>([])
  const [mapping, setMapping] = useState<Mapping>(emptyMapping)
  const [fileName, setFileName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<{ families: number; products: number } | null>(null)

  const preview = useMemo(() => validateRows(sourceRows, headers, mapping, products, familiesQuery.data ?? []), [familiesQuery.data, headers, mapping, products, sourceRows])
  const invalidCount = preview.filter((row) => row.errors.length > 0).length
  const newFamilies = unique(preview.filter((row) => row.familyCode && !row.family).map((row) => `${row.familyCode} · ${row.familyName}`))

  const upload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return
    setBusy(true); setError(null); setResult(null)
    try {
      const rows: Cell[][] = file.name.toLowerCase().endsWith('.csv')
        ? parseCsv(await file.text())
        : await readXlsxFile(file) as unknown as Cell[][]
      const nextHeaders = (rows[0] ?? []).map(cellText)
      if (nextHeaders.length === 0) throw new Error('empty')
      setHeaders(nextHeaders)
      setSourceRows(rows.slice(1))
      setMapping(inferMapping(nextHeaders))
      setFileName(file.name)
    } catch {
      setHeaders([]); setSourceRows([]); setMapping(emptyMapping)
      setError('파일을 읽지 못했습니다. 첫 행에 열 이름이 있는 XLSX, XLS 또는 CSV 파일인지 확인해 주세요.')
    } finally { setBusy(false); event.target.value = '' }
  }

  const apply = async () => {
    if (!requestContext || preview.length === 0 || invalidCount > 0) return
    setBusy(true); setError(null); setResult(null)
    try {
      let familyChanges = 0
      const independentRows = preview.filter((row) => !row.familyCode && row.product?.productFamilyId)
      for (const family of familiesQuery.data ?? []) {
        const removals = new Set(independentRows.filter((row) => row.product?.productFamilyId === family.id).map((row) => row.product!.id))
        if (removals.size === 0) continue
        const children = family.children.filter((child) => !removals.has(child.productId)).map(childInput)
        await replaceChildren(family, children, 'Excel 가져오기에서 독립 제품으로 변경')
        familyChanges += 1
      }

      const grouped = groupByRows(preview.filter((row) => row.familyCode), (row) => normalizeCode(row.familyCode))
      for (const rows of grouped.values()) {
        const existing = rows[0].family
        const imported = rows.map((row) => ({ productId: row.product!.id, displayOrder: row.familyOrder! }))
        if (existing) {
          const importedIds = new Set(imported.map((child) => child.productId))
          const children = [...existing.children.filter((child) => !importedIds.has(child.productId)).map(childInput), ...imported]
            .sort((left, right) => left.displayOrder - right.displayOrder)
          await replaceChildren(existing, children, 'Excel 가져오기에서 제품군 하위 제품 변경')
        } else {
          const first = rows[0]
          const input: ProductFamilyInput = {
            familyCode: first.familyCode,
            name: first.familyName,
            categoryId: first.product?.categoryId ?? null,
            displayOrder: Math.min(...imported.map((child) => child.displayOrder)),
            memo: `제품 Excel 가져오기 · ${fileName}`,
            active: true,
            products: imported,
          }
          await api.post<ProductFamily, ProductFamilyInput>('/api/v1/product-families', requestContext, input)
        }
        familyChanges += 1
      }
      await Promise.all([onReload(), familiesQuery.reload()])
      setResult({ families: familyChanges, products: preview.length })
    } catch (caught) {
      setError(importMessage(caught))
    } finally { setBusy(false) }
  }

  const replaceChildren = async (family: ProductFamily, productsInput: ProductFamilyChildInput[], changeReason: string) => {
    if (!requestContext) return
    await api.put<ProductFamily, { products: ProductFamilyChildInput[]; entityVersion: number; changeReason: string }>(`/api/v1/product-families/${family.id}/products`, requestContext, { products: productsInput, entityVersion: family.entityVersion, changeReason })
  }

  return <section className="product-import-workspace" data-screen="ADM-PRD-IMPORT">
    <header className="panel product-import-heading">
      <div><p className="eyebrow">제품 Excel 가져오기</p><h2>파일의 제품군 연결을 안전하게 검증합니다</h2><p>상품은 코드로 찾고, 파일에 명시된 제품군만 연결합니다. 같은 이름이나 가격만으로 자동 분류하지 않습니다.</p></div>
      <button aria-label="닫기" className="bulk-quiet-button is-icon" onClick={onClose} type="button">×</button>
      <ol aria-label="Excel 가져오기 단계" className="import-stepper"><li className="active"><b>1</b><span><strong>파일 선택</strong><small>행과 열 읽기</small></span></li><li className={headers.length ? 'active' : ''}><b>2</b><span><strong>열 연결</strong><small>필드 확인</small></span></li><li className={preview.length ? 'active' : ''}><b>3</b><span><strong>검증·등록</strong><small>오류 없이 반영</small></span></li></ol>
    </header>
    <div className="panel product-import-upload">
      <div className="import-upload-icon" aria-hidden="true">⇧</div>
      <div className="import-upload-copy"><span className="bulk-level-badge family"><b>1</b>파일 선택</span><h3>제품 파일을 불러오세요</h3><p>XLSX, XLS, CSV의 첫 행을 열 이름으로 읽습니다. <code>family_code</code>, <code>family_name</code>, <code>family_display_order</code>는 필요한 경우에만 추가하세요.</p></div>
      <div className="product-import-upload-actions"><button className="bulk-action-button" onClick={downloadTemplate} type="button"><span aria-hidden="true">↓</span> 템플릿 도움말</button><label className="primary-button file-button"><span aria-hidden="true">＋</span>{busy ? '읽는 중…' : '파일 선택'}<input accept=".xlsx,.xls,.csv" disabled={busy} onChange={(event) => void upload(event)} type="file" /></label></div>
      {fileName && <p className="import-file-name">선택 파일 · {fileName} · 데이터 {sourceRows.length}행</p>}
    </div>
    {headers.length > 0 && <div className="panel product-import-mapping"><div className="import-section-heading"><span className="bulk-level-badge product"><b>2</b>열 연결</span><div><h3>파일 열과 상품 기준정보를 연결하세요</h3><p>상품 코드는 필수이며, 제품군 관련 열은 연결하지 않아도 됩니다.</p></div></div><div className="import-mapping-grid">{(Object.keys(mapping) as Field[]).map((field) => <label key={field}>{fieldLabel(field)}<select required={field === 'productCode'} value={mapping[field]} onChange={(event) => setMapping((current) => ({ ...current, [field]: event.target.value }))}><option value="">연결하지 않음</option>{headers.map((header) => <option key={header} value={header}>{header}</option>)}</select></label>)}</div></div>}
    <QueryState error={familiesQuery.error} loading={familiesQuery.loading} onRetry={() => void familiesQuery.reload()} />
    {preview.length > 0 && <div className="panel product-import-preview"><div className="import-preview-heading"><div className="import-section-heading"><span className="bulk-level-badge variant"><b>3</b>검증</span><div><h3>등록 전 결과를 확인하세요</h3><p>정상 {preview.length - invalidCount}행 · 오류 {invalidCount}행 · 새 제품군 {newFamilies.length}개</p></div></div><span className={invalidCount ? 'import-error-count' : 'import-valid-count'}>{invalidCount ? '오류 수정 필요' : '등록 가능'}</span></div>{newFamilies.length > 0 && <div className="new-family-preview"><strong>새 제품군 미리보기</strong><p>{newFamilies.join(' / ')}</p></div>}<div className="import-table-wrap"><table><thead><tr><th>행</th><th>제품</th><th>제품군</th><th>순서</th><th>검증</th></tr></thead><tbody>{preview.map((row) => <tr className={row.errors.length ? 'invalid' : ''} key={row.rowNumber}><td>{row.rowNumber}</td><td><strong>{row.product?.name ?? (row.productName || '상품 확인 필요')}</strong><small>{row.productCode}</small></td><td>{row.familyCode ? <><strong>{row.familyName}</strong><small>{row.familyCode}{row.family ? ' · 기존' : ' · 신규'}</small></> : '독립 제품'}</td><td>{row.familyOrder ?? '—'}</td><td>{row.errors.length ? <ul>{row.errors.map((message) => <li key={message}>{message}</li>)}</ul> : '정상'}</td></tr>)}</tbody></table></div>{invalidCount > 0 && <p className="import-guidance">원본 파일에서 오류를 수정한 뒤 다시 업로드해 주세요. 현재 테넌트에 없는 상품이나 다른 제품군에 연결된 상품은 자동 이동하지 않습니다.</p>}</div>}
    {error && <div className="form-error" role="alert">{error}</div>}
    {result && <div className="panel import-result" role="status"><h3>가져오기 완료</h3><p>제품 {result.products}행을 확인하고 제품군 {result.families}건을 등록·변경했습니다.</p></div>}
    {preview.length > 0 && <div className="product-import-actions"><button className="secondary-button" onClick={onClose} type="button">취소</button><button className="primary-button" disabled={busy || invalidCount > 0 || !mapping.productCode} onClick={() => void apply()} type="button">{busy ? '등록 중…' : '정상 행 등록'}</button></div>}
  </section>
}

function validateRows(sourceRows: Cell[][], headers: string[], mapping: Mapping, products: Product[], families: ProductFamily[]) {
  const productByCode = new Map(products.filter((product) => product.code).map((product) => [normalizeCode(product.code!), product]))
  const familyByCode = new Map(families.filter((family) => family.familyCode).map((family) => [normalizeCode(family.familyCode!), family]))
  const codeCounts = new Map<string, number>()
  const values = sourceRows.map((cells, index) => {
    const value = (field: Field) => cellText(cells[headers.indexOf(mapping[field])] ?? null)
    const productCode = value('productCode').trim()
    const familyCode = value('familyCode').trim()
    const rawOrder = value('familyOrder').trim()
    codeCounts.set(normalizeCode(productCode), (codeCounts.get(normalizeCode(productCode)) ?? 0) + 1)
    return { rowNumber: index + 2, productCode, productName: value('productName').trim(), familyCode, familyName: value('familyName').trim(), rawOrder }
  }).filter((row) => Object.values(row).some((value) => typeof value === 'string' && value.trim()))

  const rows: ImportRow[] = values.map((row) => {
    const product = productByCode.get(normalizeCode(row.productCode)) ?? null
    const family = familyByCode.get(normalizeCode(row.familyCode)) ?? null
    const familyOrder = row.rawOrder === '' ? null : Number(row.rawOrder)
    const errors: string[] = []
    if (!mapping.productCode) errors.push('상품 코드 열을 연결해 주세요.')
    else if (!row.productCode) errors.push('상품 코드가 없습니다.')
    else if (!product) errors.push('현재 테넌트에서 상품 코드를 찾을 수 없습니다.')
    if (row.productCode && (codeCounts.get(normalizeCode(row.productCode)) ?? 0) > 1) errors.push('파일 안에 상품 코드가 중복되었습니다.')
    if (row.familyCode) {
      if (!row.familyName) errors.push('제품군명이 필요합니다.')
      if (!Number.isInteger(familyOrder) || (familyOrder ?? -1) < 0) errors.push('제품군 표시순서는 0 이상의 정수여야 합니다.')
      if (family && normalizeText(family.name) !== normalizeText(row.familyName)) errors.push('기존 제품군 코드와 제품군명이 일치하지 않습니다.')
      if (product?.productFamilyId && product.productFamilyId !== family?.id) errors.push('다른 제품군에 연결된 상품은 상세에서 먼저 해제해 주세요.')
    }
    return { ...row, familyOrder, product, family, errors }
  })

  const grouped = groupByRows(rows.filter((row) => row.familyCode), (row) => normalizeCode(row.familyCode))
  for (const group of grouped.values()) {
    const names = unique(group.map((row) => normalizeText(row.familyName)))
    if (names.length > 1) group.forEach((row) => row.errors.push('같은 제품군 코드에 서로 다른 제품군명이 있습니다.'))
    const orders = group.map((row) => row.familyOrder).filter((order): order is number => order !== null)
    if (new Set(orders).size !== orders.length) group.forEach((row) => row.errors.push('같은 제품군 안에서 표시순서가 중복되었습니다.'))
    const existingActiveChildren = group[0].family?.children.filter((child) => child.status === 'active').length ?? 0
    const importedActiveIds = new Set(group.filter((row) => row.product?.status === 'active').map((row) => row.product!.id))
    const existingImportedIds = new Set(group[0].family?.children.map((child) => child.productId) ?? [])
    const activeCount = existingActiveChildren + [...importedActiveIds].filter((id) => !existingImportedIds.has(id)).length
    if (activeCount < 2) group.forEach((row) => row.errors.push('사용 중 제품군에는 활성 하위 제품이 2개 이상 필요합니다.'))
  }
  for (const row of rows.filter((item) => !item.familyCode && item.product?.productFamilyId)) {
    const current = families.find((family) => family.id === row.product?.productFamilyId)
    if (current?.active && current.children.filter((child) => child.status === 'active' && child.productId !== row.product?.id).length < 2) row.errors.push('독립 전환 시 기존 제품군의 활성 제품이 2개 미만이 됩니다.')
  }
  return rows
}

function inferMapping(headers: string[]): Mapping {
  return Object.fromEntries((Object.keys(emptyMapping) as Field[]).map((field) => [
    field,
    headers.find((header) => aliases[field].some((alias) => normalizeText(alias) === normalizeText(header))) ?? '',
  ])) as Mapping
}

function childInput(child: ProductFamily['children'][number]) { return { productId: child.productId, displayOrder: child.familyDisplayOrder } }
function normalizeCode(value: string) { return value.trim().toUpperCase() }
function normalizeText(value: string) { return value.trim().toLowerCase().replace(/[\s_-]+/g, '') }
function cellText(value: Cell) { return value instanceof Date ? value.toISOString().slice(0, 10) : value == null ? '' : String(value) }
function unique(values: string[]) { return [...new Set(values.filter(Boolean))] }
function groupByRows<T>(rows: T[], key: (row: T) => string) {
  const grouped = new Map<string, T[]>()
  for (const row of rows) grouped.set(key(row), [...(grouped.get(key(row)) ?? []), row])
  return grouped
}
function fieldLabel(field: Field) { return ({ productCode: '상품 코드 *', productName: '상품명', familyCode: 'family_code', familyName: 'family_name', familyOrder: 'family_display_order' })[field] }
function importMessage(caught: unknown) { return caught instanceof ApiError ? caught.message : '가져오기를 완료하지 못했습니다. 입력 파일은 유지되므로 검증 내용을 확인하고 다시 시도해 주세요.' }

function parseCsv(text: string): Cell[][] {
  const rows: string[][] = [[]]
  let value = ''; let quoted = false
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index]
    if (character === '"' && quoted && text[index + 1] === '"') { value += '"'; index += 1 }
    else if (character === '"') quoted = !quoted
    else if (character === ',' && !quoted) { rows.at(-1)!.push(value); value = '' }
    else if ((character === '\n' || character === '\r') && !quoted) {
      if (character === '\r' && text[index + 1] === '\n') index += 1
      rows.at(-1)!.push(value); value = ''; rows.push([])
    } else value += character
  }
  rows.at(-1)!.push(value)
  return rows.filter((row) => row.some((cell) => cell.trim()))
}

function downloadTemplate() {
  const csv = '\uFEFFproduct_code,product_name,family_code,family_name,family_display_order\nAQUA-050,아쿠아 선크림 50ml,AQUA-SUN,아쿠아 선크림,10\nINDEPENDENT-001,독립 제품,,,\n'
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a'); link.href = url; link.download = 'pharmnote-product-family-import-template.csv'; link.click(); URL.revokeObjectURL(url)
}
