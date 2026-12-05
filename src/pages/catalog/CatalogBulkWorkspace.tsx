import '../../styles/catalog-registration.css'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { api, ApiError } from '../../api/client'
import type { BulkCatalogCreateResponse, BulkCatalogProductRequest, BulkCreateCatalogRequest } from '../../api/generated'
import type { Product, ProductCategory, ProductFamily } from '../../api/types'
import { useApiQuery } from '../../api/useApiQuery'
import { useApiPagedQuery } from '../../api/useApiPagedQuery'
import { useAuth } from '../../auth/authContextState'
import { QueryState } from '../../shared/QueryState'
import { isWholeWonProposalPrice } from '../../shared/proposalPrice'
import { useCatalogNavigationGuard } from './useCatalogNavigationGuard'

type Pack = { key: string; name: string; conversion: string; purchase: boolean; defaultPurchase: boolean }
type Kind = { key: string; name: string; specification: string; sizeOption: string; barcode: string; increment: string; packs: Pack[] }
type Draft = { key: string; name: string; abbreviation: string; category: string; family: string; baseUnit: string; dispatch: string; sale: string; retail: string; activate: boolean; kinds: Kind[] }
type Family = { key: string; name: string; category: string; active: boolean }
const steps = ['기본 정보', '가격', '종류/사이즈·포장', '등록 미리보기']
const key = () => crypto.randomUUID()
const pack = (unit: string): Pack => ({ key: key(), name: `${unit} 기본 단위`, conversion: '1', purchase: true, defaultPurchase: true })
const kind = (unit: string): Kind => ({ key: key(), name: '', specification: '', sizeOption: '', barcode: '', increment: '1', packs: [pack(unit)] })
const product = (category = '', family = ''): Draft => ({ key: key(), name: '', abbreviation: '', category, family, baseUnit: 'ea', dispatch: '', sale: '', retail: '', activate: false, kinds: [kind('ea')] })

interface Props { onClose: () => void; onReload: () => Promise<void>; single?: boolean; source?: Product | null; onCreated?: (id: string) => void }

export function CatalogBulkWorkspace({ onClose, onReload, single = false, source = null, onCreated }: Props) {
  const { requestContext, session } = useAuth()
  // Identity changes remount this workspace in CatalogPage; uncertain commands never migrate between users.
  const identity = `${requestContext?.tenantSubdomain}:${session?.user.id}`
  const categoriesQuery = useApiQuery<ProductCategory[]>('/api/v1/product-categories?active=true')
  const familiesQuery = useApiPagedQuery<ProductFamily>('/api/v1/product-families?size=100')
  const existingProducts = useApiPagedQuery<Product>('/api/v1/products?size=100')
  const [products, setProducts] = useState<Draft[]>(() => [source ? copySaved(source) : product()])
  const [families, setFamilies] = useState<Family[]>([])
  const [step, setStep] = useState(0)
  const [reviewed, setReviewed] = useState(false)
  const [touched, setTouched] = useState<Set<string>>(new Set())
  const [reason, setReason] = useState('')
  const [dirty, setDirty] = useState(Boolean(source))
  const [saving, setSaving] = useState(false)
  const [pending, setPending] = useState<BulkCreateCatalogRequest | null>(null)
  const [result, setResult] = useState<BulkCatalogCreateResponse | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [correlation, setCorrelation] = useState<string | null>(null)
  const active = useRef(true)
  const busy = useRef(false)
  const form = useRef<HTMLFormElement>(null)
  const categories = [...(categoriesQuery.data ?? [])].sort((a, b) => a.name.localeCompare(b.name, 'ko-KR'))
  const issues = useMemo(() => validate(products, families), [products, families])
  const locked = saving || pending != null
  const acceptedNavigation = useCatalogNavigationGuard(dirty && !result, pending != null)
  useEffect(() => { active.current = true; return () => { active.current = false } }, [identity])
  useEffect(() => {
    if (!dirty || result) return
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = '' }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty, result])

  const update = (id: string, values: Partial<Draft>) => { setDirty(true); setProducts(current => current.map(item => item.key === id ? { ...item, ...values } : item)) }
  const updateKind = (item: Draft, id: string, values: Partial<Kind>) => update(item.key, { kinds: item.kinds.map(value => value.key === id ? { ...value, ...values } : value) })
  const updatePack = (item: Draft, variant: Kind, id: string, values: Partial<Pack>) => updateKind(item, variant.key, { packs: variant.packs.map(value => value.key === id ? { ...value, ...values } : value) })
  const chooseDefault = (item: Draft, variant: Kind, id: string) => updateKind(item, variant.key, { packs: variant.packs.map(value => ({ ...value, defaultPurchase: value.key === id })) })
  const makeFamily = (item: Draft) => { const family = { key: key(), name: '', category: item.category, active: false }; setFamilies(current => [...current, family]); update(item.key, { family: `new:${family.key}` }) }
  const close = () => { if (!dirty || result || window.confirm(pending ? '저장 결과를 아직 확인하지 못했습니다. 같은 작업으로 재시도할 수 있도록 화면을 유지하는 것이 좋습니다. 닫으시겠습니까?' : '입력한 내용을 저장하지 않고 닫으시겠습니까?')) acceptedNavigation(onClose) }
  const review = () => { setReviewed(true); setStep(3); requestAnimationFrame(() => form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()) }
  const save = async (next: boolean) => {
    if (!requestContext || busy.current || (!pending && (issues.size || !reason.trim()))) { review(); return }
    const body = pending ?? command(products, families, reason, key())
    busy.current = true; setSaving(true); setPending(body); setError(null); setCorrelation(null)
    try {
      const response = await api.post<BulkCatalogCreateResponse, BulkCreateCatalogRequest>('/api/v1/products/bulk', requestContext, body)
      if (!active.current) return
      setPending(null); setDirty(false); setResult(response.data)
      try { await onReload() } catch { if (active.current) setError('등록은 완료되었습니다. 목록을 다시 조회해 주세요.') }
      if (!active.current) return
      if (next) {
        const previous = products[0]
        setProducts([product(previous.category, previous.family.startsWith('new:') ? response.data.families?.find(item => item.clientKey === previous.family.slice(4))?.family?.id ?? '' : previous.family)])
        setFamilies([]); setReason(''); setReviewed(false); setTouched(new Set()); setStep(0); setResult(null)
      } else if (single && onCreated) {
        const created = response.data.products?.[0]?.product?.id
        if (created) acceptedNavigation(() => onCreated(created))
      }
    } catch (caught) {
      if (!active.current) return
      setError(caught instanceof ApiError ? caught.message : '저장 결과를 확인하지 못했습니다. 같은 작업으로 다시 시도해 주세요.')
      setCorrelation(caught instanceof ApiError ? caught.correlationId ?? null : null)
      // A definite rejected transaction can be corrected. Transport/server uncertainty keeps the exact body locked.
      if (caught instanceof ApiError && caught.status >= 400 && caught.status < 500 && caught.status !== 408) setPending(null)
    } finally { busy.current = false; if (active.current) setSaving(false) }
  }
  const field = (label: string, path: string, child: ReactNode) => <label key={path || label} data-field-path={path || undefined} onBlurCapture={() => { if (path) setTouched(current => new Set(current).add(path)) }} className="catalog-registration-field"><span>{label}</span>{child}{(reviewed || touched.has(path)) && issues.has(path) && <small role="alert">{issues.get(path)}</small>}</label>
  const invalid = (path: string) => (reviewed || touched.has(path)) && issues.has(path)

  if (result) return <section className="panel" aria-live="polite"><h2>등록 완료</h2><p>제품 {result.createdProductCount}개 · 종류/사이즈 {result.createdVariantCount}개 · 포장 {result.createdPackUnitCount}개를 저장했습니다.</p><button type="button" onClick={onClose}>제품 목록에서 확인</button></section>
  return <form ref={form} className="catalog-registration" onSubmit={event => { event.preventDefault(); void save(false) }}>
    <header><h2>{source ? '저장된 제품 복사' : single ? '제품 등록' : '제품 대량 등록'}</h2><p>제품을 먼저 입력하고 필요한 제품군을 연결하세요. 제품 코드와 종류/사이즈 코드는 저장 후 자동 발급됩니다.</p><button type="button" disabled={saving} onClick={close}>닫기</button></header>
    <nav aria-label="제품 등록 단계">{steps.map((name, index) => <button aria-current={step === index ? 'step' : undefined} key={name} type="button" disabled={saving} onClick={() => index === 3 ? review() : setStep(index)}>{index + 1}. {name}</button>)}</nav>
    <QueryState error={categoriesQuery.error ?? familiesQuery.error} correlationId={categoriesQuery.correlationId ?? familiesQuery.correlationId} loading={categoriesQuery.loading || familiesQuery.loading} onRetry={() => void Promise.all([categoriesQuery.reload(), familiesQuery.reload()])} />
    <fieldset disabled={locked}>
      {products.map((item, index) => <article className="catalog-registration-product panel" key={item.key}>
        <header><h3>제품 {index + 1} · {item.name || '새 제품'}</h3>{!single && <div><button type="button" onClick={() => { setProducts(current => [...current, duplicate(item)]); setDirty(true) }} disabled={products.length >= 50}>복사</button><button type="button" onClick={() => { setProducts(current => current.filter(value => value.key !== item.key)); setDirty(true) }} disabled={products.length === 1}>제거</button></div>}</header>
        {step === 0 && <div className="catalog-registration-grid">
          {field('제품명', `${item.key}:name`, <input aria-invalid={invalid(`${item.key}:name`)} maxLength={200} value={item.name} onChange={event => update(item.key, { name: event.target.value })} />)}
          {field('판매표시명 (선택)', '', <input maxLength={200} value={item.abbreviation} onChange={event => update(item.key, { abbreviation: event.target.value })} />)}
          {field('카테고리', `${item.key}:category`, <select aria-invalid={invalid(`${item.key}:category`)} value={item.category} onChange={event => update(item.key, { category: event.target.value })}><option value="">선택하세요</option>{categories.map(category => <option value={category.id} key={category.id}>{category.name}</option>)}</select>)}
          {field('최소단위', `${item.key}:unit`, <input aria-invalid={invalid(`${item.key}:unit`)} maxLength={30} value={item.baseUnit} onChange={event => { const unit = event.target.value; update(item.key, { baseUnit: unit, kinds: item.kinds.map(value => ({ ...value, packs: value.packs.map(pack => pack.conversion === '1' ? { ...pack, name: `${unit} 기본 단위` } : pack) })) }) }} />)}
          {field('제품군 (선택)', '', <select value={item.family} onChange={event => event.target.value === '__new' ? makeFamily(item) : update(item.key, { family: event.target.value })}><option value="">제품군 없음</option>{(familiesQuery.data ?? []).map(family => <option value={family.id} key={family.id}>{family.name}</option>)}{families.map(family => <option value={`new:${family.key}`} key={family.key}>새 제품군 · {family.name || '이름 입력'}</option>)}<option value="__new">새 제품군 만들기</option></select>)}
          {item.family.startsWith('new:') && families.filter(family => item.family === `new:${family.key}`).map(family => <section className="catalog-registration-family" key={family.key}>{field('새 제품군명', `${family.key}:name`, <input aria-invalid={invalid(`${family.key}:name`)} maxLength={160} value={family.name} onChange={event => { setFamilies(current => current.map(value => value.key === family.key ? { ...value, name: event.target.value } : value)); setDirty(true) }} />)}<label><input type="checkbox" checked={family.active} onChange={event => { setFamilies(current => current.map(value => value.key === family.key ? { ...value, active: event.target.checked } : value)); setDirty(true) }} />제품군 사용 시작 (활성 제품 2개 이상)</label>{reviewed && issues.has(`${family.key}:active`) && <p role="alert">{issues.get(`${family.key}:active`)}</p>}</section>)}
          {(existingProducts.data ?? []).some(saved => [item.name, item.abbreviation].some(draftName => [saved.name, saved.productNameAbbr ?? ''].some(savedName => similarName(draftName, savedName)))) && <p role="status">비슷한 제품명 또는 판매표시명의 저장된 제품이 있습니다. 내용을 확인한 뒤 별도 제품으로 등록할 수 있습니다.</p>}
        </div>}
        {step === 1 && <div className="catalog-registration-grid">{([['dispatch', '담당자출고가'], ['sale', '거래처매출가'], ['retail', '권장 소비자가']] as const).map(([type, label]) => field(label, `${item.key}:${type}`, <input aria-invalid={invalid(`${item.key}:${type}`)} key={type} type="number" min="0" step="1" value={item[type]} onChange={event => update(item.key, { [type]: event.target.value })} />))}<p>세 가격은 등록일의 같은 적용 기간에 저장됩니다. 0원도 명시적으로 입력할 수 있습니다.</p></div>}
        {step === 2 && <section aria-label={`${item.name || `제품 ${index + 1}`} 종류/사이즈`}>
          {item.kinds.map((variant, kindIndex) => <section className="catalog-registration-kind" key={variant.key}>
            <header className="catalog-registration-kind-header"><h4>종류/사이즈 {kindIndex + 1}</h4><button type="button" disabled={item.kinds.length === 1} onClick={() => update(item.key, { kinds: item.kinds.filter(value => value.key !== variant.key) })}>종류/사이즈 {kindIndex + 1} 제거</button></header>
            <div className="catalog-registration-grid">
            {field('종류/사이즈', `${variant.key}:name`, <input aria-invalid={invalid(`${variant.key}:name`)} maxLength={150} value={variant.name} onChange={event => updateKind(item, variant.key, { name: event.target.value })} />)}
            {field('규격 (선택)', '', <input maxLength={300} value={variant.specification} onChange={event => updateKind(item, variant.key, { specification: event.target.value })} />)}
            {field('사이즈·옵션 (선택)', '', <input maxLength={180} value={variant.sizeOption} onChange={event => updateKind(item, variant.key, { sizeOption: event.target.value })} />)}
            {field('바코드 (선택)', '', <input maxLength={100} value={variant.barcode} onChange={event => updateKind(item, variant.key, { barcode: event.target.value })} />)}
            {field('판매 증감', `${variant.key}:increment`, <input aria-invalid={invalid(`${variant.key}:increment`)} type="number" min="1" step="1" value={variant.increment} onChange={event => updateKind(item, variant.key, { increment: event.target.value })} />)}
          </div><p className="catalog-registration-code-hint">종류/사이즈 코드는 저장 후 자동 발급됩니다.</p>
            <header className="catalog-registration-pack-header"><h5>포장 단위</h5><button type="button" onClick={() => updateKind(item, variant.key, { packs: [...variant.packs, { key: key(), name: '', conversion: '', purchase: true, defaultPurchase: false }] })}>포장 추가</button></header>
            <div className="catalog-registration-pack-scroll"><table aria-label={`${variant.name || `종류/사이즈 ${kindIndex + 1}`} 포장`}><colgroup><col className="pack-name-column" /><col className="pack-conversion-column" /><col className="pack-selection-column" /><col className="pack-selection-column" /><col className="pack-action-column" /></colgroup><thead><tr><th>포장명</th><th>환산 수량 ({item.baseUnit})</th><th>기본 매입</th><th>매입 사용</th><th>관리</th></tr></thead><tbody>{variant.packs.map((pack, packIndex) => <tr className={packIndex === 0 ? 'catalog-registration-base-pack' : undefined} key={pack.key}><td><input aria-label={`포장 ${packIndex + 1} 이름`} value={pack.name} maxLength={100} onChange={event => updatePack(item, variant, pack.key, { name: event.target.value })} />{packIndex === 0 && <small>기본 단위 · 환산 수량 고정</small>}</td><td><input aria-label={`포장 ${packIndex + 1} 환산 수량`} type="number" min="1" step="1" disabled={packIndex === 0} value={pack.conversion} onChange={event => updatePack(item, variant, pack.key, { conversion: event.target.value })} /></td><td><input aria-label={`포장 ${packIndex + 1} 기본 매입`} type="radio" name={`default-${variant.key}`} disabled={!pack.purchase} checked={pack.defaultPurchase} onChange={() => chooseDefault(item, variant, pack.key)} /></td><td><input aria-label={`포장 ${packIndex + 1} 매입 사용`} type="checkbox" checked={pack.purchase} onChange={event => updatePack(item, variant, pack.key, { purchase: event.target.checked, defaultPurchase: event.target.checked && pack.defaultPurchase })} /></td><td><button type="button" disabled={packIndex === 0} onClick={() => updateKind(item, variant.key, { packs: variant.packs.filter(value => value.key !== pack.key) })}>제거</button></td></tr>)}</tbody></table></div>{reviewed && issues.has(`${variant.key}:packs`) && <p role="alert">{issues.get(`${variant.key}:packs`)}</p>}</section>)}
          <div className="catalog-registration-add-actions"><button type="button" disabled={products.reduce((sum, value) => sum + value.kinds.length, 0) >= 500} onClick={() => update(item.key, { kinds: [...item.kinds, kind(item.baseUnit)] })}>종류/사이즈 추가</button></div>
        </section>}
        {step === 3 && <section><dl><dt>제품명</dt><dd>{item.name || '미입력'}</dd><dt>판매표시명</dt><dd>{item.abbreviation.trim() || '미등록'}</dd><dt>제품 코드</dt><dd>저장 후 자동 발급</dd><dt>종류/사이즈 코드</dt><dd>저장 후 자동 발급</dd><dt>카테고리</dt><dd>{categories.find(value => value.id === item.category)?.name || '미선택'}</dd><dt>제품군</dt><dd>{item.family.startsWith('new:') ? families.find(value => item.family === `new:${value.key}`)?.name || '새 제품군명 미입력' : (familiesQuery.data ?? []).find(value => value.id === item.family)?.name || '제품군 없음'}</dd><dt>가격</dt><dd>담당자출고가 {item.dispatch || '미입력'}원 · 거래처매출가 {item.sale || '미입력'}원 · 권장 소비자가 {item.retail || '미입력'}원</dd></dl><ul>{item.kinds.map(variant => <li key={variant.key}>{variant.name || '종류/사이즈 미입력'} · {variant.specification || '규격 미입력'}{variant.sizeOption.trim() && <> · 사이즈·옵션 {variant.sizeOption.trim()}</>}<ul>{variant.packs.map(pack => <li key={pack.key}>{pack.name || '포장명 미입력'} · {pack.conversion || '?'} {item.baseUnit} · {pack.purchase ? '매입 사용' : '매입 사용 안 함'}{pack.defaultPurchase ? ' · 기본 매입' : ''}</li>)}</ul></li>)}</ul><label><input type="checkbox" checked={item.activate} onChange={event => update(item.key, { activate: event.target.checked })} />검수 후 제품 사용 시작</label></section>}
      </article>)}
      {!single && step !== 3 && <div className="catalog-registration-add-actions"><button type="button" disabled={products.length >= 50} onClick={() => { setProducts(current => [...current, product()]); setDirty(true) }}>제품 추가</button></div>}
      {step === 3 && <>{issues.size > 0 && <section role="alert"><h3>입력 내용을 확인해 주세요</h3><ul>{[...issues.entries()].map(([path, message]) => <li key={path}><button type="button" onClick={() => { setStep(path.endsWith(':dispatch') || path.endsWith(':sale') || path.endsWith(':retail') ? 1 : products.some(item => path.startsWith(item.key)) || families.some(item => path.startsWith(item.key)) ? 0 : 2); requestAnimationFrame(() => [...(form.current?.querySelectorAll<HTMLElement>('[data-field-path]') ?? [])].find(element => element.dataset.fieldPath === path)?.querySelector<HTMLElement>('input,select,textarea')?.focus()) }}>{message}</button></li>)}</ul></section>}<label>등록 사유<textarea value={reason} maxLength={500} onChange={event => { setReason(event.target.value); setDirty(true) }} /></label><p>제품 {products.length}개 · 종류/사이즈 {products.reduce((sum, item) => sum + item.kinds.length, 0)}개 · 포장 {products.reduce((sum, item) => sum + item.kinds.reduce((count, variant) => count + variant.packs.length, 0), 0)}개</p></>}
    </fieldset>
    <QueryState loading={saving} error={error} correlationId={correlation} />
    {pending && !saving && <p role="status">저장 결과가 불확실하여 입력을 잠갔습니다. 같은 내용과 작업 번호로 다시 확인합니다.</p>}
    <footer>{step > 0 && <button type="button" disabled={saving} onClick={() => setStep(step - 1)}>이전</button>}{step < 3 ? <button className="catalog-registration-primary-action" type="button" disabled={saving} onClick={() => step === 2 ? review() : setStep(step + 1)}>다음</button> : <><button className="catalog-registration-primary-action" type="submit" disabled={saving || (!pending && (issues.size > 0 || !reason.trim()))}>{pending ? '같은 작업으로 다시 시도' : '등록 저장'}</button>{single && !pending && <button type="button" disabled={saving || issues.size > 0 || !reason.trim()} onClick={() => void save(true)}>저장하고 다음 제품 등록</button>}</>}</footer>
  </form>
}

function validate(products: Draft[], families: Family[]): Map<string, string> {
  const issues = new Map<string, string>()
  if (!products.length || products.length > 50 || products.reduce((count, item) => count + item.kinds.length, 0) > 500) issues.set('products', '제품은 1~50개, 종류/사이즈는 총 500개까지 등록할 수 있습니다.')
  products.forEach((item, index) => {
    const title = item.name || `제품 ${index + 1}`
    if (!item.name.trim()) issues.set(`${item.key}:name`, `${title}: 제품명을 입력해 주세요.`)
    if (!item.category) issues.set(`${item.key}:category`, `${title}: 카테고리를 선택해 주세요.`)
    if (!item.baseUnit.trim()) issues.set(`${item.key}:unit`, `${title}: 최소단위를 입력해 주세요.`)
    for (const type of ['dispatch', 'sale', 'retail'] as const) if (!isWholeWonProposalPrice(item[type])) issues.set(`${item.key}:${type}`, `${title}: 세 가격을 0 이상의 정수로 입력해 주세요.`)
    item.kinds.forEach((variant, variantIndex) => {
      const title = `${item.name || `제품 ${index + 1}`} 종류/사이즈 ${variantIndex + 1}`
      if (!variant.name.trim()) issues.set(`${variant.key}:name`, `${title}: 이름을 입력해 주세요.`)
      if (!positive(variant.increment)) issues.set(`${variant.key}:increment`, `${title}: 판매 증감은 1 이상의 정수여야 합니다.`)
      if (variant.packs.some(pack => !pack.name.trim() || !positive(pack.conversion)) || new Set(variant.packs.map(pack => Number(pack.conversion))).size !== variant.packs.length || variant.packs.filter(pack => pack.defaultPurchase && pack.purchase).length !== 1 || variant.packs.some(pack => pack.defaultPurchase && !pack.purchase)) issues.set(`${variant.key}:packs`, `${title}: 포장명, 서로 다른 양의 환산 수량과 기본 매입 단위 1개를 확인해 주세요.`)
    })
  })
  families.filter(family => products.some(item => item.family === `new:${family.key}`)).forEach(family => {
    if (!family.name.trim()) issues.set(`${family.key}:name`, '새 제품군명을 입력해 주세요.')
    if (family.active && products.filter(item => item.family === `new:${family.key}` && item.activate).length < 2) issues.set(`${family.key}:active`, `${family.name || '새 제품군'}: 활성 제품이 2개 이상 필요합니다.`)
  })
  return issues
}
function similarName(left: string, right: string) {
  const normalize = (name: string) => name.normalize('NFC').toLocaleLowerCase('ko-KR').replace(/\s+/g, '')
  const draft = normalize(left), saved = normalize(right)
  return Boolean(draft && saved && (draft === saved || (Math.min(draft.length, saved.length) >= 2 && (draft.includes(saved) || saved.includes(draft)))))
}
function positive(value: string) { return /^\d+$/.test(value) && Number.isSafeInteger(Number(value)) && Number(value) > 0 && Number(value) <= 2147483647 }
function command(products: Draft[], families: Family[], reason: string, idempotencyKey: string): BulkCreateCatalogRequest {
  const convert = (item: Draft): BulkCatalogProductRequest => ({ clientKey: item.key, code: null, name: item.name.trim(), productNameAbbr: item.abbreviation.trim() || null, categoryId: item.category, existingFamilyId: item.family && !item.family.startsWith('new:') ? item.family : null, defaultSalePrice: Number(item.sale), dispatchUnitPrice: Number(item.dispatch), recommendedRetailUnitPrice: Number(item.retail), activate: item.activate, variants: item.kinds.map(variant => ({ variantName: variant.name.trim(), displayName: variant.name.trim(), specificationText: variant.specification.trim() || null, sizeOption: variant.sizeOption.trim() || null, barcode: variant.barcode.trim() || null, baseUnit: item.baseUnit.trim(), salesIncrementQuantity: Number(variant.increment), packUnits: variant.packs.map(pack => ({ name: pack.name.trim(), conversionQuantity: Number(pack.conversion), purchaseEnabled: pack.purchase, defaultPurchase: pack.defaultPurchase })) })) })
  return { changeReason: reason.trim(), idempotencyKey, families: families.filter(family => products.some(item => item.family === `new:${family.key}`)).map(family => ({ clientKey: family.key, name: family.name.trim(), familyCode: null, categoryId: family.category || null, displayOrder: 0, memo: null, active: family.active, products: products.filter(item => item.family === `new:${family.key}`).map(convert) })), independentProducts: products.filter(item => !item.family.startsWith('new:')).map(convert) }
}
function duplicate(item: Draft): Draft { return { ...item, key: key(), name: `${item.name} 복사`, activate: false, kinds: item.kinds.map(variant => ({ ...variant, key: key(), barcode: '', packs: variant.packs.map(pack => ({ ...pack, key: key() })) })) } }
function copySaved(source: Product): Draft {
  const value = product(source.categoryId, source.productFamilyId ?? '')
  const unit = source.baseUnitCode || source.variants[0]?.baseUnit || 'ea'
  return { ...value, name: source.name, abbreviation: source.productNameAbbr ?? '', baseUnit: unit, dispatch: source.dispatchUnitPrice == null ? '' : String(source.dispatchUnitPrice), sale: source.hasCurrentDefaultSalePrice === false || source.defaultSalePrice == null ? '' : String(source.defaultSalePrice), retail: source.recommendedRetailPrice == null ? '' : String(source.recommendedRetailPrice), kinds: source.variants.length ? source.variants.map(variant => ({ key: key(), name: variant.displayName, specification: variant.specificationText ?? '', sizeOption: variant.sizeOption ?? '', barcode: '', increment: String(variant.salesIncrementQuantity), packs: variant.packUnits.length ? [...(!variant.packUnits.some(pack => pack.conversionQuantity === 1) ? [{ id: '', name: `${unit} 기본 단위`, conversionQuantity: 1, purchaseEnabled: true, defaultPurchase: !variant.packUnits.some(pack => pack.defaultPurchase) }] : []), ...variant.packUnits].sort((a, b) => Number(b.conversionQuantity === 1) - Number(a.conversionQuantity === 1)).map(pack => ({ key: key(), name: pack.name, conversion: String(pack.conversionQuantity), purchase: pack.purchaseEnabled ?? true, defaultPurchase: pack.defaultPurchase })) : [pack(unit)] })) : [kind(unit)] }
}
