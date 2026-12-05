import { AuditActionDialog } from '../../shared/AuditActionDialog'
import { deletionAllowed, deletionTargetId, type CatalogDeletionController } from './useCatalogDeletion'
import { formatNumber } from '../../shared/format'
import '../../styles/catalog-deletion.css'

export function CatalogDeletionAction({ controller, variantId = null, label = '삭제', name, disabled = false }: {
  controller: CatalogDeletionController; variantId?: string | null; label?: string; name: string; disabled?: boolean
}) {
  const target = controller.findTarget(variantId)
  const pending = controller.command && deletionTargetId(controller.command.target) === variantId
  const blockers = target?.blockers ?? []
  return <div className="catalog-deletion-action">
    <button aria-label={`${name} 삭제`} className="secondary-button catalog-delete-button" disabled={disabled || controller.busy || Boolean(controller.accepted)
      || (!pending && (controller.locked || controller.query.loading || !deletionAllowed(target)))}
      onClick={() => controller.open(variantId)} type="button">{pending ? '삭제 결과 확인' : label}</button>
    {controller.query.loading && <small role="status">삭제 가능 여부 확인 중</small>}
    {blockers.map(blocker => <small key={blocker.code}>{blocker.message}{blocker.code === 'last_active_variant' && ' 제품 전체 삭제 가능 여부를 확인하거나 제품 사용 중지를 먼저 검토해 주세요.'}</small>)}
  </div>
}

export function CatalogDeletionFeedback({ controller }: { controller: CatalogDeletionController }) {
  if (controller.selection) return null
  if (controller.command) return <div className="catalog-deletion-feedback" role="status"><p>삭제 결과가 아직 확인되지 않았습니다. 같은 작업으로 결과를 확인해 주세요.</p><button className="secondary-button" onClick={() => controller.open(deletionTargetId(controller.command!.target))} type="button">삭제 결과 다시 확인</button></div>
  if (controller.accepted && controller.error) return <div className="catalog-deletion-feedback" role="status"><p>{controller.error}</p><button className="secondary-button" disabled={controller.busy} onClick={() => void controller.retryAcceptedRead()} type="button">최신 목록 다시 조회</button></div>
  if (controller.query.error) return <div className="catalog-deletion-feedback" role="alert"><p>{controller.query.error}</p><button className="secondary-button" onClick={() => void controller.refresh()} type="button">삭제 가능 여부 다시 확인</button></div>
  return null
}

export function CatalogDeletionDialog({ controller, dirty = false }: { controller: CatalogDeletionController; dirty?: boolean }) {
  const target = controller.selection
  const dependencies = target?.dependencies
  const rows = [
    ['종류/사이즈', dependencies?.variants], ['포장단위', dependencies?.packUnits], ['판매가격', dependencies?.productPrices],
    ['매입처 연결', dependencies?.supplierMappings], ['매입 가격', dependencies?.supplierPrices], ['거래처 제품 연결', dependencies?.accountMappings],
  ] as const
  return <AuditActionDialog key={target?.previewVersion ?? 'closed'} open={target !== null} title={`${target?.name ?? '기준정보'} 삭제`}
    description="이 기준정보와 아래 연결 정보를 영구 삭제합니다. 삭제 후 복구할 수 없습니다."
    confirmLabel={controller.command ? '같은 작업으로 결과 확인' : target?.targetType === 'variant' ? '종류/사이즈 영구 삭제' : '제품 영구 삭제'}
    busy={controller.busy} danger confirmDisabled={!controller.canConfirm} lockedReason={controller.command?.body.changeReason}
    error={controller.error ?? controller.query.error} onCancel={controller.close} onConfirm={controller.confirm}>
    <dl className="impact-summary catalog-deletion-summary"><div><dt>대상 이름</dt><dd>{target?.name}</dd></div><div><dt>코드</dt><dd>{target?.code || '미등록'}</dd></div>
      {rows.filter(([, count]) => count !== undefined && count > 0).map(([label, count]) => <div key={label}><dt>함께 삭제 · {label}</dt><dd>{formatNumber(count!)}개</dd></div>)}
      {rows.every(([, count]) => count === 0) && <div className="full"><dt>연결 정보</dt><dd>함께 삭제할 연결 정보가 없습니다.</dd></div>}
    </dl>
    {dirty && <p className="catalog-deletion-dirty" role="note">저장하지 않은 변경 사항이 있습니다. 삭제하면 이 편집 내용도 버려집니다. 취소하면 편집 내용이 유지됩니다.</p>}
    {(target?.blockers ?? []).map(blocker => <p className="form-error" key={blocker.code}>{blocker.message}</p>)}
    {controller.needsReview && <button className="secondary-button" disabled={controller.query.loading} onClick={() => void controller.reviewAgain()} type="button">{controller.query.loading ? '삭제 가능 여부 확인 중' : '최신 삭제 정보 다시 확인'}</button>}
  </AuditActionDialog>
}
