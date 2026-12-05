interface MetricCardProps {
  label: string
  value: string
  note: string
  tone?: 'default' | 'accent' | 'warning'
}

export function MetricCard({
  label,
  value,
  note,
  tone = 'default',
}: MetricCardProps) {
  return (
    <article className={`metric-card ${tone}`}>
      <span>{label}</span>
      <strong>{value}</strong>
      <p>{note}</p>
    </article>
  )
}
