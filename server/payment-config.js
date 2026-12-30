// An explicit server setting selects the payment environment. Never infer it from a key.
export function paymentConfig(env = process.env) {
  const mode = (env.PAYMENT_MODE || 'test').trim()
  if (!['test', 'live'].includes(mode)) throw Error('PAYMENT_MODE must be test or live')
  if (mode === 'test') return { mode, key: env.PAYSTACK_TEST_KEY || '' }
  if (!env.DATABASE_URL || env.LOCAL_MAIL || env.NODE_ENV !== 'production')
    throw Error('Live checkout requires production, PostgreSQL and real email delivery')
  if (!/^sk_live_[a-zA-Z0-9]+$/.test(env.PAYSTACK_LIVE_KEY || ''))
    throw Error('Configure PAYSTACK_LIVE_KEY on the server before enabling live payments')
  return {
    mode,
    destinations: parseDestinations(env.PAYSTACK_DESTINATIONS),
    key: env.PAYSTACK_LIVE_KEY,
    paused: env.LIVE_CHECKOUT_ENABLED !== 'true',
  }
}

// Provisioned by the operator after matching the business to the verified bank beneficiary.
export function parseDestinations(raw = '{}') {
  let entries
  try {
    entries = JSON.parse(raw)
  } catch {
    throw Error('Invalid PAYSTACK_DESTINATIONS JSON')
  }
  const result = new Map(),
    seen = new Set()
  if (!entries || Array.isArray(entries) || typeof entries !== 'object')
    throw Error('Invalid destination list')
  for (const [bid, code] of Object.entries(entries)) {
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(bid) ||
      typeof code !== 'string' ||
      !/^ACCT_[a-zA-Z0-9]+$/.test(code) ||
      seen.has(code)
    )
      throw Error('Check business IDs and unique Paystack subaccount codes')
    seen.add(code)
    result.set(bid, code)
  }
  return result
}
