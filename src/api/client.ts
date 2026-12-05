import type {
  ApiEnvelope,
  ApiErrorPayload,
  AuthSession,
} from './types'
import type {
  ActivationCompletionResponse,
  ActivationValidationResponse,
  CompleteActivationRequest,
  CreateMarketingInquiryRequest,
  LoginRequest,
  LogoutRequest,
  MarketingInquiryResponse,
  RefreshTokenRequest,
  ValidateActivationRequest,
} from './generated'
import { apiBaseUrl, assertEnvironmentBoundary, isUat } from '../environment'

export interface RequestContext {
  tenantSubdomain: string
  accessToken?: string
}

export class ApiError extends Error {
  readonly status: number
  readonly code: string
  readonly correlationId?: string
  readonly retryable: boolean
  readonly detail?: string | null
  readonly fieldErrors: ApiErrorPayload['fieldErrors']

  constructor(status: number, payload: ApiErrorPayload) {
    super(payload.message)
    this.name = 'ApiError'
    this.status = status
    this.code = payload.code
    this.correlationId = payload.correlationId
    this.retryable = payload.retryable ?? false
    this.detail = payload.detail
    this.fieldErrors = payload.fieldErrors ?? []
  }

  get isConflict() {
    return this.status === 409
  }

  get isPermissionDenied() {
    return this.status === 403
  }
}

export class ApiTransportError extends Error {
  readonly retryable = true

  constructor(cause?: unknown) {
    super(isUat ? 'UAT 서버에 연결할 수 없습니다. 잠시 후 다시 시도해 주세요.' : 'API 서버에 연결할 수 없습니다.')
    this.name = 'ApiTransportError'
    this.cause = cause
  }
}

async function transport(
  path: string,
  context: RequestContext | null,
  init: RequestInit = {},
): Promise<{ response: Response; payload: unknown }> {
  assertEnvironmentBoundary(isUat, apiBaseUrl, window.location.hostname)
  const headers = new Headers(init.headers)
  if (!headers.has('Accept')) headers.set('Accept', 'application/json')
  if (context) {
    headers.set('X-Tenant-Subdomain', context.tenantSubdomain)
  }
  if (init.body) {
    headers.set('Content-Type', 'application/json')
  }
  if (context?.accessToken) {
    headers.set('Authorization', `Bearer ${context.accessToken}`)
  }

  const response = await fetch(`${apiBaseUrl}${path}`, {
    ...init,
    headers,
  }).catch((cause: unknown) => {
    throw new ApiTransportError(cause)
  })
  const contentType = response.headers.get('content-type') ?? ''
  const payload = contentType.includes('application/json')
    ? await response.json()
    : null
  if (!response.ok) {
    if (response.status === 403 && path !== '/api/v1/users/me/capabilities') {
      window.dispatchEvent(new CustomEvent('pharmnote:permission-denied', { detail: context }))
    }
    const stoppedGateway = response.status === 500 && payload != null
      && typeof payload === 'object' && !('code' in payload)
      && payload.message === 'Internal Server Error'
    if (isUat && ([502, 503, 504].includes(response.status) || stoppedGateway)) {
      throw new ApiError(response.status, {
        code: 'UAT-UNAVAILABLE',
        message: 'UAT 서버에 연결할 수 없습니다. 잠시 후 다시 시도해 주세요.',
        retryable: true,
      })
    }
    throw new ApiError(response.status, (payload ?? {
      code: 'COMMON-999',
      message: '서버 응답을 확인할 수 없습니다.',
      retryable: response.status >= 500,
    }) as ApiErrorPayload)
  }
  return { response, payload }
}

async function request<T>(path: string, context: RequestContext | null, init: RequestInit = {}): Promise<ApiEnvelope<T>> {
  return (await transport(path, context, init)).payload as ApiEnvelope<T>
}

async function downloadFile(path: string, context: RequestContext, signal?: AbortSignal) {
    const { response } = await transport(path, context, { signal, headers: { Accept: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' } })
    if (!response.headers.get('content-type')?.includes('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')) {
      throw new Error('엑셀 파일을 확인할 수 없습니다. 다시 시도해 주세요.')
    }
    const disposition = response.headers.get('content-disposition') ?? ''
    const encoded = /filename\*=UTF-8''([^;]+)/i.exec(disposition)?.[1]
    let filename: string | null = null
    if (encoded) {
      try { filename = decodeURIComponent(encoded) } catch { /* Fall back only for callers with a legacy filename. */ }
    }
    if (filename && (/[\\/\u0000-\u001f]/.test(filename) || !filename.endsWith('.xlsx'))) filename = null
    return { blob: await response.blob(), filename }
}

export const api = {
  downloadFile,
  async download(path: string, context: RequestContext, signal?: AbortSignal) {
    return (await downloadFile(path, context, signal)).blob
  },

  createMarketingInquiry(body: CreateMarketingInquiryRequest) {
    return request<MarketingInquiryResponse>('/api/v1/public/inquiries', null, {
      method: 'POST',
      body: JSON.stringify(body),
    })
  },

  login(tenantSubdomain: string, loginId: string, password: string) {
    const body: LoginRequest = { loginId, password }
    return request<AuthSession>('/api/v1/auth/login', { tenantSubdomain }, {
      method: 'POST',
      body: JSON.stringify(body),
    })
  },

  validateActivation(tenantSubdomain: string, token: string) {
    const body: ValidateActivationRequest = { token }
    return request<ActivationValidationResponse>('/api/v1/auth/activation/validate', {
      tenantSubdomain,
    }, {
      method: 'POST',
      body: JSON.stringify(body),
    })
  },

  completeActivation(
    tenantSubdomain: string,
    token: string,
    password: string,
    passwordConfirmation: string,
  ) {
    const body: CompleteActivationRequest = { token, password, passwordConfirmation }
    return request<ActivationCompletionResponse>('/api/v1/auth/activation/complete', {
      tenantSubdomain,
    }, {
      method: 'POST',
      body: JSON.stringify(body),
    })
  },

  prototypeAdminLogin(tenantSubdomain: string) {
    return request<AuthSession>('/api/v1/auth/prototype-admin-session', {
      tenantSubdomain,
    }, {
      method: 'POST',
    })
  },

  refresh(tenantSubdomain: string, refreshToken: string) {
    const body: RefreshTokenRequest = { refreshToken }
    return request<AuthSession>('/api/v1/auth/refresh', { tenantSubdomain }, {
      method: 'POST',
      body: JSON.stringify(body),
    })
  },

  logout(tenantSubdomain: string, refreshToken: string) {
    const body: LogoutRequest = { refreshToken }
    return request<{ loggedOut: boolean }>('/api/v1/auth/logout', {
      tenantSubdomain,
    }, {
      method: 'POST',
      body: JSON.stringify(body),
    })
  },

  get<T>(path: string, context: RequestContext) {
    return request<T>(path, context)
  },

  post<T, TBody>(
    path: string,
    context: RequestContext,
    body?: TBody,
    options: MutationOptions = {},
  ) {
    const headers = mutationHeaders(options)
    return request<T>(path, context, {
      method: 'POST',
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  },

  /** Send an already serialized JSON command when decimal literals must remain exact. */
  postJson<T>(path: string, context: RequestContext, body: string, options: MutationOptions = {}) {
    JSON.parse(body)
    return request<T>(path, context, { method: 'POST', headers: mutationHeaders(options), body })
  },

  put<T, TBody>(
    path: string,
    context: RequestContext,
    body: TBody,
    options: MutationOptions = {},
  ) {
    return request<T>(path, context, {
      method: 'PUT',
      headers: mutationHeaders(options),
      body: JSON.stringify(body),
    })
  },

  patch<T, TBody>(
    path: string,
    context: RequestContext,
    body: TBody,
    options: MutationOptions = {},
  ) {
    return request<T>(path, context, {
      method: 'PATCH',
      headers: mutationHeaders(options),
      body: JSON.stringify(body),
    })
  },

  delete<T, TBody>(
    path: string,
    context: RequestContext,
    body: TBody,
    options: MutationOptions = {},
  ) {
    return request<T>(path, context, {
      method: 'DELETE',
      headers: mutationHeaders(options),
      body: JSON.stringify(body),
    })
  },
}

export interface MutationOptions {
  idempotencyKey?: string
  expectedVersion?: number | string
}

function mutationHeaders(options: MutationOptions) {
  const headers = new Headers()
  if (options.idempotencyKey) {
    headers.set('Idempotency-Key', options.idempotencyKey)
  }
  if (options.expectedVersion !== undefined) {
    headers.set('If-Match', String(options.expectedVersion))
  }
  return headers
}
