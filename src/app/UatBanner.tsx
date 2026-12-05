import { isUat } from '../environment'
import './uat.css'

export function UatBanner() {
  if (!isUat) return null
  return <div className="uat-environment-banner" role="note"><strong>UAT</strong><span>테스트 환경 · 운영 데이터와 분리</span></div>
}
