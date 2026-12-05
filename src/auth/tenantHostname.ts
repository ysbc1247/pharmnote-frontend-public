const TENANT_BY_HOSTNAME: Readonly<Record<string, string>> = {
  'tenant.example.invalid': 'demo',
  'uat.example.invalid': 'demo',
}

export function resolveLoginTenant(hostname = window.location.hostname) {
  const normalized = hostname.trim().toLowerCase().replace(/\.$/, '')
  const configured = TENANT_BY_HOSTNAME[normalized]
  if (configured) return configured
  if (normalized.endsWith('.pharm-note.com')) {
    const subdomain = normalized.slice(0, -'.pharm-note.com'.length)
    if (subdomain && !subdomain.includes('.')) return subdomain
  }
  return 'demo'
}
