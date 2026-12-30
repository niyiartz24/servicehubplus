import { createHmac, timingSafeEqual } from 'node:crypto'
import { check, verifyWallet, notify } from '../shared/model.js'
import { id } from './store.js'
export function gateway(
  store,
  key = '',
  http = fetch,
  { mode = 'test', paused = true, destinations = new Map() } = {},
) {
  const live = mode === 'live'
  const enabled = (live ? /^sk_live_[a-zA-Z0-9]+$/ : /^sk_test_[a-zA-Z0-9]+$/).test(key)
  const available = (bid) => enabled && (!live || (!paused && destinations.has(bid)))
  const ready = (bid) =>
    check(available(bid), 'Paystack checkout is unavailable for this business.', 503)
  const configured = () => check(enabled, 'Paystack verification unavailable.', 503)
  async function call(path, body) {
    configured()
    let data
    try {
      const res = await http('https://api.paystack.co/' + path, {
        redirect: 'error',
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
  async function start({ ref, email, amount, commission }) {
    const row = await store.get(
      'SELECT c.bid,c.url,r.destination,r.payer FROM charges c LEFT JOIN checkout_routes r ON c.ref=r.ref WHERE c.ref=?',
      ref,
    )
    check(row, 'Payment not found', 404)
    ready(row.bid)
    const route = {}
    if (live) {
      check(
        row.destination && row.destination === destinations.get(row.bid) && row.payer === email,
        'Payment destination changed',
        409,
      )
      check(
        Number.isSafeInteger(commission) && commission >= 0 && commission < amount,
        'Check the commission for this payment before continuing.',
        409,
      )
      const sub = await call('subaccount/' + encodeURIComponent(row.destination))
      check(
        sub.domain === 'live' &&
          sub.subaccount_code === row.destination &&
          [1, true].includes(sub.active) &&
          [1, true].includes(sub.is_verified) &&
          [0, '0', '0.00'].includes(sub.percentage_charge),
        'Paystack must verify the business payout account and its fee settings first.',
        409,
      )
      Object.assign(route, {
        subaccount: row.destination,
        bearer: 'subaccount',
        transaction_charge: commission,
      })
    }
    if (row.url) return row.url
    const r = await call('transaction/initialize', {
      reference: ref,
      email,
      amount,
      currency: 'NGN',
      ...route,
    })
    check(
      r.reference === ref && /^https:\/\/checkout\.paystack\.com\//.test(r.authorization_url),
      'Invalid checkout response',
      502,
    )
    await store.exec('UPDATE charges SET url=? WHERE ref=?', r.authorization_url, ref)
    return r.authorization_url
  }
  async function verify(ref) {
    const row = await store.get(
      'SELECT c.bid,r.destination,r.payer FROM charges c LEFT JOIN checkout_routes r ON c.ref=r.ref WHERE c.ref=?',
      ref,
    )
    check(row, 'Payment not found', 404)
    const d = await call('transaction/verify/' + encodeURIComponent(ref))
    check(d.domain === mode && d.reference === ref, 'Gateway reference mismatch', 409)
    await store.transaction(async () => {
      const b = await store.read(row.bid, false)
      const p = b.payments.find((p) => p.ref === ref && p.route === 'Wallet')
      check(p, 'Payment not found', 404)
      if (p.status === 'Paid' || p.status === 'Review') return
      if (live && d.status === 'success') {
        check(d.amount === p.amount && d.currency === 'NGN', 'Payment amount mismatch', 409)
        if (d.transaction_charge != null)
          check(d.transaction_charge === p.commission, 'Payment split requires review.', 409)
        const target =
          typeof d.subaccount === 'string' ? d.subaccount : d.subaccount?.subaccount_code
        check(
          p.live &&
            row.destination &&
            row.destination === target &&
            d.customer?.email?.toLowerCase() === row.payer,
          'Check Paystack beneficiary and payer before granting credit.',
          409,
        )
        if (p.status !== 'Pending') {
          p.status = 'Review'
          notify(b, id(), 'Late payment requires review · ' + p.code, null, 'Payments')
          await store.write(b, 'paystack', 'late-success')
          return
        }
      }
      if (['failed', 'abandoned'].includes(d.status) && p.status === 'Pending') {
        p.status = 'Failed'
        notify(b, id(), 'Payment failed · ' + p.code, p.clientId, 'Payments')
      } else verifyWallet(b, ref, d, id)
      await store.write(b, 'paystack', 'verification')
    })
  }
  async function webhook(raw, signature) {
    configured()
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
  return { ready, start, verify, webhook, enabled, available }
}
