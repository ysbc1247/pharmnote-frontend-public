import { api, type RequestContext } from './client'
import type {
  CatalogDeletionPreviewResponse,
  CatalogDeletionResultResponse,
  CatalogDeletionTargetResponse,
  DeleteCatalogRequest,
} from './generated'

export const catalogDeletionPreviewLimit = 100

const dependencyFields = ['variants', 'packUnits', 'productPrices', 'supplierMappings', 'supplierPrices', 'accountMappings'] as const

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function matchesIdentity(value: unknown, productId: string, variantId: string | null): value is Record<string, unknown> {
  return record(value) && value.productId === productId
    && value.targetType === (variantId === null ? 'product' : 'variant')
    && (variantId === null ? value.productVariantId == null : value.productVariantId === variantId)
}

function validTarget(value: unknown, productId: string, variantId: string | null) {
  if (!matchesIdentity(value, productId, variantId) || typeof value.name !== 'string' || !value.name.trim()
    || (value.code != null && typeof value.code !== 'string') || typeof value.allowed !== 'boolean'
    || typeof value.previewVersion !== 'string' || !value.previewVersion.trim()
    || !Array.isArray(value.blockers) || !record(value.dependencies)) return false
  const dependencies = value.dependencies
  return value.blockers.every(blocker => record(blocker) && typeof blocker.code === 'string' && typeof blocker.message === 'string')
    && dependencyFields.every(field => Number.isSafeInteger(dependencies[field]) && Number(dependencies[field]) >= 0)
}

/** Preview only the selected detail surface; list/search clients must not call this. */
export async function getCatalogDeletionPreview(
  context: RequestContext,
  productId: string,
  variantIds: readonly string[] = [],
  includeProduct = true,
) {
  const selectedIds = [...new Set(variantIds)]
  if (selectedIds.length > catalogDeletionPreviewLimit) throw new Error('삭제 가능 여부는 한 번에 100개 종류까지 확인할 수 있습니다.')
  const response = await api.get<CatalogDeletionPreviewResponse>(selectedIds.length
    ? `/api/v1/products/${productId}/deletion-preview?includeProduct=${includeProduct}&variantIds=${selectedIds.map(encodeURIComponent).join(',')}`
    : `/api/v1/products/${productId}/deletion-preview?includeProduct=${includeProduct}`, context)
  const data: unknown = response?.data
  if (!record(data) || (includeProduct ? !validTarget(data.product, productId, null) : data.product != null) || !Array.isArray(data.variants)) {
    throw new Error('삭제 가능 여부를 확인할 수 없습니다. 다시 조회해 주세요.')
  }
  const variants = data.variants
  if (variants.length !== selectedIds.length
    || !selectedIds.every(id => variants.filter(target => validTarget(target, productId, id)).length === 1)) {
    throw new Error('삭제 가능 여부를 확인할 수 없습니다. 다시 조회해 주세요.')
  }
  return response
}

/** Callers retain this exact target, reason and key until an uncertain result is resolved. */
export async function deleteCatalogTarget(
  context: RequestContext,
  target: CatalogDeletionTargetResponse,
  body: DeleteCatalogRequest,
  idempotencyKey: string,
) {
  const productId = target.productId
  const variantId = target.productVariantId ?? null
  if (!productId || !validTarget(target, productId, variantId) || target.allowed !== true || target.blockers?.length
    || !idempotencyKey || !body.changeReason?.trim()) throw new Error('삭제 대상을 다시 확인해 주세요.')
  const response = await api.delete<CatalogDeletionResultResponse, DeleteCatalogRequest>(
    variantId === null ? `/api/v1/products/${productId}` : `/api/v1/products/${productId}/variants/${variantId}`,
    context, body, { expectedVersion: target.previewVersion, idempotencyKey },
  )
  if (!matchesIdentity(response?.data, productId, variantId) || response.data.deleted !== true) {
    throw new Error('삭제 결과를 확인하지 못했습니다. 같은 작업으로 다시 확인해 주세요.')
  }
  return response
}
