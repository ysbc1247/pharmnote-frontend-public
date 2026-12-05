import { formatNumber } from './format'

type SavedPackaging = {
  enteredQuantitySnapshot?: number | null
  packUnitNameSnapshot?: string | null
  packUnitCodeSnapshot?: string | null
  packInputDescriptionSnapshot?: string | null
}

export function statementPackagingLabel(line: SavedPackaging) {
  if (line.packInputDescriptionSnapshot) return line.packInputDescriptionSnapshot
  const unit = line.packUnitNameSnapshot || line.packUnitCodeSnapshot
  return line.enteredQuantitySnapshot != null && unit
    ? `${formatNumber(line.enteredQuantitySnapshot)}${unit}`
    : '기록 없음'
}
