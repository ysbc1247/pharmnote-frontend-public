export const isUat = import.meta.env.VITE_APP_ENVIRONMENT === 'uat'
export const apiBaseUrl = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/$/, '')

export function assertEnvironmentBoundary(
  uat: boolean,
  apiUrl: string,
  hostname: string,
) {
  const host = hostname.toLowerCase().replace(/\.$/, '')
  const uatHost = host === 'uat.example.invalid' || /^uat\.[a-z0-9]+\.amplifyapp\.com$/.test(host)
  if (uatHost && !uat) throw new Error('UAT 배포 설정을 확인해 주세요.')
  if (!uat && apiUrl === 'https://uat-api.example.invalid') {
    throw new Error('앱 환경 설정을 확인해 주세요.')
  }
  if (uat && apiUrl !== 'https://uat-api.example.invalid') {
    throw new Error('UAT 서버 설정을 확인해 주세요.')
  }
  if (uat && (host === 'pharm-note.com' || host === 'tenant.example.invalid')) {
    throw new Error('UAT 전용 주소로 접속해 주세요.')
  }
}
