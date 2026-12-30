import { createHmac, timingSafeEqual } from 'node:crypto'
import { check, verifyWallet, notify } from '../shared/model.js'
import { id } from './store.js'
export function gateway(store, key = '', http = fetch) {
  const enabled = /^sk_test_[a-zA-Z0-9]+$/.test(key)
  const ready = () =>
    check(
      enabled,
      'Paystack test mode is not configured. Ask the owner about direct transfer.',
      503,
    )
  async function call(path, body) {
    ready()
    let data
    try {
      const res = await http('https://api.paystack.co/transaction/' + path, {
        method: body ? 'POST' : 'GET',
        headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(14000),
      })
      if (res.ok) data = await res.json()
    } catch {}
    check(
      data?.status === true && data.data,
      'Gateway unavailable. Check the payment status before retrying.',
      502,
    )
    return data.data
  }
  async function start({ ref, email, amount }) {
    const row = await store.get('SELECT url FROM charges WHERE ref=?', ref)
    check(row, 'Payment not found', 404)
    if (row.url) return row.url
    const r = await call('initialize', { reference: ref, email, amount, currency: 'NGN' })
    check(
      r.reference === ref && /^https:\/\/checkout\.paystack\.com\//.test(r.authorization_url),
      'Invalid checkout response',
      502,
    )
    await store.exec('UPDATE charges SET url=? WHERE ref=?', r.authorization_url, ref)
    return r.authorization_url
  }
  async function verify(ref) {
    const row = await store.get('SELECT bid FROM charges WHERE ref=?', ref)
    check(row, 'Payment not found', 404)
    const d = await call('verify/' + encodeURIComponent(ref))
    check(d.domain === 'test' && d.reference === ref, 'Gateway reference mismatch', 409)
    await store.transaction(async () => {
      const b = await store.read(row.bid)
      const p = b.payments.find((p) => p.ref === ref && p.route === 'Wallet')
      check(p, 'Payment not found', 404)
      if (p.status === 'Paid') return
      if (['failed', 'abandoned'].includes(d.status) && p.status === 'Pending') {
        p.status = 'Failed'
        notify(b, id(), 'Payment failed · ' + p.code, p.clientId, 'Payments')
      } else verifyWallet(b, ref, d, id)
      await store.write(b, 'paystack', 'verification')
    })
  }
  async function webhook(raw, signature) {
    ready()
    const mac = createHmac('sha512', key).update(raw).digest()
    check(
      typeof signature === 'string' &&
        /^[a-f0-9]{128}$/.test(signature) &&
        timingSafeEqual(mac, Buffer.from(signature, 'hex')),
      'Invalid event',
      401,
    )
    const e = JSON.parse(raw)
    if (
      e.event === 'charge.success' &&
      typeof e.data?.reference === 'string' &&
      (await store.get('SELECT bid FROM charges WHERE ref=?', e.data.reference))
    )
      await verify(e.data.reference)
  }
  return { ready, start, verify, webhook, enabled }
}
