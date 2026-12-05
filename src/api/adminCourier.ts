import type { CourierRequest } from './types'
import type { CourierRequestResponse } from './generated'

export interface AdminCourierRequest extends CourierRequest, Pick<CourierRequestResponse, 'currentStockAvailability'> {
  currentStockShortageVariantCount?: number | null
}

export interface AdminCourierOverview {
  businessDate: string
  completedFrom: string
  completedToExclusive: string
  requestedCount: number
  inReviewCount: number
  completedTodayCount: number
  revisionRequestedCount: number
  stockShortageRequestCount: number
}
