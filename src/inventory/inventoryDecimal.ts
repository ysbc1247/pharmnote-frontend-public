/** Fixed four-place decimal arithmetic; no binary floating-point amount totals. */
export function decimalUnits(value: string): bigint | null {
  const raw = value.replaceAll(',', '')
  if (!/^\d+(\.\d{1,4})?$/.test(raw)) return null
  const [whole, fraction = ''] = raw.split('.')
  if (BigInt(whole) >= 100_000_000_000_000n) return null
  return BigInt(whole) * 10_000n + BigInt(fraction.padEnd(4, '0'))
}
export function formatDecimalUnits(value: bigint): string {
  const negative = value < 0n
  const absolute = negative ? -value : value
  const fraction = (absolute % 10_000n).toString().padStart(4, '0').replace(/0+$/, '')
  return `${negative ? '-' : ''}${(absolute / 10_000n).toLocaleString('ko-KR')}${fraction ? `.${fraction}` : ''}`
}
export function formatDecimalInput(value: string): string {
  const raw = value.replaceAll(',', '')
  if (!raw) return ''
  const [whole, fraction] = raw.split('.')
  return `${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}${fraction === undefined ? '' : `.${fraction}`}`
}
export function validOpeningQuantity(value: string): boolean {
  return /^\d+$/.test(value) && Number(value) <= 2_147_483_647
}
