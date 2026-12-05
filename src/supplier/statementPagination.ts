export interface StatementMetrics {
  header: number
  continuationFooter: number
  finalFooter: number
  rows: number[]
}
export interface StatementSlice { from: number; to: number; final: boolean }

/** Pixel measurements use the same physical width, fonts and padding as print. */
export function paginateStatement(metrics: StatementMetrics, height: number): StatementSlice[] {
  if (![height, metrics.header, metrics.continuationFooter, metrics.finalFooter, ...metrics.rows].every(value => Number.isFinite(value) && value >= 0) || height <= 0) throw new Error('출력 크기를 확인하지 못했습니다.')
  const result: StatementSlice[] = []
  let from = 0
  while (from < metrics.rows.length) {
    let used = metrics.header
    let to = from
    while (to < metrics.rows.length && used + metrics.rows[to] + metrics.continuationFooter <= height) {
      used += metrics.rows[to]
      to++
    }
    if (to === from) throw new Error('한 품목의 내용이 한 페이지를 넘습니다. 출력 내용을 확인해 주세요.')
    if (to === metrics.rows.length && used + metrics.finalFooter > height) {
      // Move enough trailing rows to the final totals page when possible.
      while (to > from + 1 && used + metrics.finalFooter > height) used -= metrics.rows[--to]
    }
    const final = to === metrics.rows.length && used + metrics.finalFooter <= height
    result.push({ from, to, final })
    from = to
    if (from === metrics.rows.length && !final) break
  }
  if (result.length === 0 || !result.at(-1)!.final) {
    if (metrics.header + metrics.finalFooter > height) throw new Error('거래 정보와 합계가 한 페이지를 넘습니다. 출력 내용을 확인해 주세요.')
    result.push({ from: metrics.rows.length, to: metrics.rows.length, final: true })
  }
  return result
}

export function combinedStatementsFit(metrics: StatementMetrics[], cutHeight: number, height: number) {
  return metrics.length === 2 && metrics.every(item => item.header > 0)
    && metrics.reduce((sum, item) => sum + item.header + item.finalFooter + item.rows.reduce((a, b) => a + b, 0), cutHeight) <= height
}
