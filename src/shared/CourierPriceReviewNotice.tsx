import type { CourierRequest } from '../api/types'
import { courierPriceReviewRequired } from './courierPrice'
import './courierPrice.css'

export function CourierPriceReviewNotice({ request }: { request: CourierRequest }) {
  if (!courierPriceReviewRequired(request)) return null
  return <section aria-label="판매단가 재확인 안내" className="courier-price-review" role="status">
    <strong>담당자의 판매단가 재확인이 필요합니다.</strong>
    <p>이전 요청의 추천단가 근거를 확인할 수 없습니다. 담당자가 모바일에서 추천단가와 실제 판매단가를 확인하고 다시 제출해야 출고할 수 있습니다.</p>
    <p>{request.status === 'revision_requested'
      ? '담당자의 수정·재제출을 기다려 주세요.'
      : request.status === 'requested'
        ? '확인을 시작한 뒤 요청 전체를 반송해 주세요.'
        : '요청 전체를 반송하고 판매단가 재확인이 필요하다는 사유를 남겨 주세요.'}</p>
  </section>
}
