import { api, type RequestContext } from '../api/client'
import type { AdminUser } from '../api/types'
import type { ChangeAdminUserProductManagementRequest, UserCapabilitiesResponse } from '../api/generated'

export type ProductManagementCapabilities = UserCapabilitiesResponse

export function changeProductManagementCapability(context: RequestContext, userId: string, body: ChangeAdminUserProductManagementRequest) {
  return api.put<AdminUser, ChangeAdminUserProductManagementRequest>(`/api/v1/admin/users/${userId}/product-management-capability`, context, body)
}
