import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import type { Account, AccountProductMapping, Product } from '../../api/types'
import { useAuth } from '../../auth/authContextState'
import { formatCurrency, formatDate } from '../../shared/format'
import { AccountProductEditor } from './AccountProductEditor'
import { AccountProductFamilyRegistration } from './AccountProductFamilyRegistration'

interface Props { account: Account; products: Product[]; onReload: () => Promise<void> }

export function AccountProductPanel(props: Props) {
  const { session, tenantSubdomain } = useAuth()
  return <ProductWorkspace key={`${session?.user.id}:${tenantSubdomain}:${props.account.id}`} {...props} />
}

function ProductWorkspace({ account, products, onReload }: Props) {
  const productsById = useMemo(() => new Map(products.map(product => [product.id, product])), [products])
  const [editor, setEditor] = useState<{ mapping: AccountProductMapping | null; statusOnly?: boolean } | null>(null)
  const [familyOpen, setFamilyOpen] = useState(false)
  const mappings = [...account.productMappings].sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0) || (productsById.get(a.productId)?.name ?? '').localeCompare(productsById.get(b.productId)?.name ?? '', 'ko'))
  return <section className="account-products-card">
    <header><div><h2>취급 제품 및 가격</h2><p>거래처 단가와 적용 시작일을 함께 관리합니다. 가격이 없으면 추천 후보에서 제외됩니다.</p></div><button className="account-primary-button" onClick={() => setEditor({ mapping: null })} type="button">취급 제품 등록</button></header>
    <div className="account-table-scroll"><table><thead><tr><th className="numeric">순서</th><th>제품</th><th className="numeric">거래처 단가</th><th>적용 시작일</th><th className="numeric">제품 기본 판매가</th><th className="numeric">추천 판매가</th><th>상태</th><th aria-label="제품 작업" /></tr></thead><tbody>
      {mappings.map(mapping => {
        const product = productsById.get(mapping.productId)
        return <tr key={mapping.id}>
          <td className="numeric">{mapping.displayOrder ?? '—'}</td>
          <td><Link to={`/admin/products/${mapping.productId}`}>{product?.name ?? '제품 정보 없음'}</Link><small>{product?.code ?? '—'}</small></td>
          <td className="numeric">{mapping.accountDefaultPrice == null ? '미설정' : formatCurrency(mapping.accountDefaultPrice)}</td>
          <td>{mapping.accountSalePriceEffectiveFrom ? formatDate(mapping.accountSalePriceEffectiveFrom) : '—'}</td>
          <td className="numeric">{product?.hasCurrentDefaultSalePrice ? formatCurrency(product.defaultSalePrice) : '미설정'}</td>
          <td className="numeric">확인 필요</td>
          <td><span className={`account-status ${mapping.status === 'active' ? 'active' : 'inactive'}`}><i />{mapping.status === 'active' ? '사용 중' : '사용 중지'}</span></td>
          <td><div className="account-row-actions"><button type="button" onClick={() => setEditor({ mapping: { ...mapping } })}>수정</button><button type="button" onClick={() => setEditor({ mapping: { ...mapping }, statusOnly: true })}>{mapping.status === 'active' ? '비활성' : '재활성화'}</button></div></td>
        </tr>
      })}
    </tbody></table></div>
    {mappings.length === 0 && <div className="account-empty-state"><strong>등록된 취급 제품이 없습니다</strong><span>제품과 거래처 단가를 관리하려면 취급 제품을 등록해 주세요.</span></div>}
    <div className="account-family-tools"><button className="account-secondary-button" aria-expanded={familyOpen} disabled={familyOpen} onClick={() => setFamilyOpen(true)} type="button">제품군으로 일괄 등록</button>{familyOpen && <AccountProductFamilyRegistration accountId={account.id} mappings={mappings} onReload={onReload} />}</div>
    {editor && <AccountProductEditor accountId={account.id} existingMappings={mappings} mapping={editor.mapping} statusOnly={editor.statusOnly} products={products} onClose={() => setEditor(null)} onReload={onReload} />}
  </section>
}
