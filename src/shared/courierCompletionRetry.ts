/** Only confirmed transactional rejection codes may begin a fresh reviewed command. */
export function courierCompletionRolledBack(status: number, code: string): boolean {
  return (status === 400 && ['CRH-003', 'COMMON-001', 'COMMON-002'].includes(code)) ||
    (status === 409 && ['INV-003', 'CRH-002', 'TXN-002'].includes(code))
}
