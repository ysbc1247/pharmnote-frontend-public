const COURIER_REQUEST_NUMBER = /^CRQ-[0-9]{8}-[0-9A-F]{8}$/

export const COURIER_REQUEST_NUMBER_UNAVAILABLE = '요청번호 확인 중'

export function displayCourierRequestNumber(value: string | null | undefined) {
  return value && COURIER_REQUEST_NUMBER.test(value)
    ? value
    : COURIER_REQUEST_NUMBER_UNAVAILABLE
}
