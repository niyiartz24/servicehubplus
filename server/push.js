import { GoogleAuth } from 'google-auth-library'
import { createHash } from 'node:crypto'
import { check, offset, today } from '../shared/model.js'
const sha = (s) => createHash('sha256').update(s).digest('hex')
const categories = ['billing', 'renewals', 'support', 'business', 'admin']
const dayMs = 86400000
const safe = (s) => typeof s === 'string' && /^[a-zA-Z0-9_-]{32,128}$/.test(s)
export function firebase(env = process.env, http = fetch) {
  const {
    FCM_PROJECT_ID: project,
    FCM_APP_ID: appId,
    FCM_API_KEY: apiKey,
    FCM_SENDER_ID: sender,
    GOOGLE_APPLICATION_CREDENTIALS: file,
  } = env
  if (!project && !appId && !sender && !apiKey) return null
  if (
    !file ||
    !/^[-a-z0-9]+$/.test(project || '') ||
    !apiKey ||
    !/^\d+$/.test(sender || '') ||
    !appId?.startsWith('1:' + sender + ':android:')
  )
    throw Error('Check the FCM public configuration and server credentials')
  const auth = new GoogleAuth({
    keyFile: file,
    scopes: ['https://www.googleapis.com/auth/firebase.messaging'],
  })
  return {
    config: { project, appId, apiKey, sender },
    async send(token, data) {
      const access = await auth.getAccessToken()
      const res = await http(
        'https://fcm.googleapis.com/v1/projects/' + project + '/messages:send',
        {
          method: 'POST',
          headers: { authorization: 'Bearer ' + access, 'content-type': 'application/json' },
          body: JSON.stringify({
            message: { token, data, android: { priority: 'HIGH', ttl: '86400s' } },
          }),
          signal: AbortSignal.timeout(12000),
        },
      )
      if (res.ok) return 'ok'
      const err = await res.json()
      if (err.error?.details?.some((d) => d.errorCode === 'UNREGISTERED')) return 'invalid'
      throw Error('Push delivery failed')
    },
  }
}
export function notifications(store, adminEmail, provider, proof) {
  const { all, exec, get, transaction } = store
  const allowed = (phone, c) => JSON.parse(phone.categories).includes(c)
  async function register(a, token, p) {
    check(safe(p.device), 'Invalid device')
    const device = sha(p.device)
    if (p.disable) {
      await exec('DELETE FROM phones WHERE device=? AND uid=?', device, a.uid)
      return { ok: true }
    }
    check(
      safe(p.binding) &&
        Array.isArray(p.categories) &&
        p.categories.length > 0 &&
        p.categories.every((c) => categories.includes(c)),
      'Choose notification categories',
    )
    if (p.categories.includes('admin')) {
      const old = await get(
        'SELECT categories,binding FROM phones WHERE device=? AND uid=? AND expires>?',
        device,
        a.uid,
        Date.now(),
      )
      if (!old || !allowed(old, 'admin') || old.binding !== p.binding || a.email !== adminEmail)
        await proof.admin(a, token)
    }
    if (p.registration)
      check(
        provider &&
          typeof p.registration === 'string' &&
          /^[a-zA-Z0-9_:-]{30,4096}$/.test(p.registration),
        'Invalid push configuration',
      )
    await transaction(async () => {
      const old = await get('SELECT * FROM phones WHERE device=?' + store.db.lock, device)
      if (p.registration)
        await exec(
          'DELETE FROM phones WHERE registration=? AND device<>? AND uid=?',
          p.registration,
          device,
          a.uid,
        )
      if (old && (old.uid !== a.uid || old.binding !== p.binding))
        await exec('DELETE FROM phones WHERE device=?', device)
      const sessionHash = sha(token)
      const session = await get(
        'SELECT expires FROM sessions WHERE hash=? AND uid=?',
        sessionHash,
        a.uid,
      )
      check(session, 'Sign in again', 401)
      await exec(
        'INSERT INTO phones VALUES(?,?,?,?,?,?,?) ON CONFLICT(device) DO UPDATE SET session_hash=excluded.session_hash,registration=excluded.registration,categories=excluded.categories,expires=excluded.expires',
        device,
        a.uid,
        sessionHash,
        p.binding,
        p.registration || null,
        JSON.stringify(p.categories),
        session.expires,
      )
      for (const c of categories)
        if (!p.categories.includes(c))
          await exec('DELETE FROM alerts WHERE device=? AND category=?', device, c)
    })
    return { ok: true }
  }
  async function enqueue(
    bid,
    event,
    category,
    target,
    record,
    headline,
    clientId = null,
    skip = '',
  ) {
    const rows =
      category === 'admin'
        ? await all(
            'SELECT p.* FROM phones p JOIN accounts a ON a.uid=p.uid WHERE a.email=? AND p.expires>?',
            adminEmail,
            Date.now(),
          )
        : await all(
            "SELECT p.* FROM phones p JOIN members m ON m.uid=p.uid WHERE m.bid=? AND (m.role='owner' OR m.clientid=?) AND p.expires>?",
            bid,
            clientId,
            Date.now(),
          )
    for (const r of rows)
      if (r.uid !== skip && allowed(r, category)) {
        await exec(
          'INSERT INTO alerts(device,event,bid,category,target,record_id,headline,created) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING',
          r.device,
          event,
          bid,
          category,
          target,
          record || '',
          headline,
          Date.now(),
        )
      }
  }
  const admin = (bid, event, title) => enqueue(bid, event, 'admin', 'Admin', '', title)
  store.hooks.admin = admin
  store.hooks.event = async (b, e, uid, op) => {
    const type = {
      Invoices: 'billing',
      Payments: 'billing',
      Wallet: 'billing',
      Support: 'support',
      Services: 'renewals',
      Subscription: 'business',
      Clients: 'business',
      Domains: 'business',
    }[e.section]
    if (!type) return
    if (op === 'settle' && e.section === 'Wallet')
      await admin(b.id, e.id + '-admin', 'Settlement requested')
    const action = {
      grant: 'Premium activated',
      downgrade: 'Plan changed to Free',
      decline: 'Premium request declined',
      approve: 'Workspace approved',
      restore: 'Workspace access restored',
      suspend: 'Workspace suspended',
    }[op.split('.')[1]]
    await enqueue(
      b.id,
      e.id,
      type,
      e.section,
      e.record,
      e.headline || action || e.section + ' update',
      e.clientId,
      e.section === 'Support' ? uid : '',
    )
  }
  async function schedule(now = Date.now()) {
    const day = today(now)
    const rows = await all("SELECT bid FROM business_access WHERE status='Active'")
    for (const { bid } of rows)
      await transaction(async () => {
        const x = await get('SELECT * FROM business_access WHERE bid=?' + store.db.lock, bid)
        if (x.status !== 'Active') return
        const b = await store.read(bid)
        for (const s of b.services) {
          if (!s.due || !['Active', 'Expiring'].includes(s.status)) continue
          for (const n of [7, 3, 1])
            if (s.due === offset(day, n)) {
              await enqueue(
                bid,
                'renew-' + s.id + '-' + s.due + '-' + n,
                'renewals',
                'Services',
                s.id,
                n === 1 ? 'Service renewal due tomorrow' : 'Service renewal in ' + n + ' days',
                s.clientId,
              )
            }
        }
        const end = Number(x.until_ms)
        if (x.tier === 'Premium' && end && end <= now && now - end < dayMs) {
          const event = 'expired-' + bid + '-' + end
          await admin(bid, event + '-admin', 'A Premium subscription expired')
          await enqueue(bid, event, 'business', 'Subscription', '', 'Premium expired')
        }
      })
    await exec('DELETE FROM alerts WHERE created<?', Date.now() - 2 * dayMs)
    await exec('DELETE FROM phones WHERE expires<=?', Date.now())
    if (provider) flush().catch(() => console.warn('Push delivery deferred'))
    return { ok: true, checked: rows.length }
  }
  // Only the device can fetch its limited notification feed. It cannot read workspace records.
  const query = `SELECT t.*,p.uid,p.registration,p.binding,p.categories,a.email,m.role,m.clientid,x.status,x.until_ms,x.requested,b.body
 FROM alerts t JOIN phones p ON t.device=p.device JOIN accounts a ON p.uid=a.uid
 JOIN businesses b ON b.bid=t.bid JOIN business_access x ON x.bid=t.bid
 LEFT JOIN members m ON m.uid=p.uid AND m.bid=t.bid WHERE p.expires>? AND t.created>?`
  function valid(r) {
    if (!allowed(r, r.category)) return false
    if (r.category === 'admin' && (!adminEmail || r.email !== adminEmail)) return false
    if (r.event.startsWith('expired-') && Number(r.until_ms) > Date.now()) return false
    if (r.event.startsWith('request-') && !Number(r.requested)) return false
    if (r.category === 'admin') return true
    if (!r.role || (r.status !== 'Active' && !(r.target === 'Subscription' && r.role === 'owner')))
      return false
    const b = JSON.parse(r.body)
    if (r.role === 'client' && !b.clients.some((c) => c.id === r.clientid && c.enabled))
      return false
    if (
      r.target === 'Invoices' &&
      r.headline === 'New invoice' &&
      b.invoices.some((i) => i.id === r.record_id && i.status === 'Overdue')
    )
      return false
    if (
      r.target === 'Invoices' &&
      ['Invoice overdue', 'New invoice'].includes(r.headline) &&
      !b.invoices.some((i) => i.id === r.record_id && ['Pending', 'Overdue'].includes(i.status))
    )
      return false
    if (
      r.headline === 'Transfer awaiting review' &&
      !b.payments.some((t) => t.id === r.record_id && t.status === 'Pending')
    )
      return false
    if (r.event.startsWith('renew-'))
      return b.services.some(
        (s) =>
          s.id === r.record_id &&
          r.event.startsWith('renew-' + s.id + '-' + s.due + '-') &&
          ['Active', 'Expiring'].includes(s.status),
      )
    return true
  }
  const packet = (r) => ({
    event: r.event,
    binding: r.binding,
    bid: r.bid,
    category: r.category,
    target: r.target,
    record: r.record_id,
    title: r.headline,
  })
  let latestCheck = 0,
    checkPending
  async function poll(p) {
    check(safe(p.device), 'Invalid device', 403)
    const device = sha(p.device)
    const row = await get(
      'SELECT binding FROM phones WHERE device=? AND expires>?',
      device,
      Date.now(),
    )
    check(row && row.binding === p.binding, 'Reconnect your device', 403)
    if (p.registration) {
      check(
        provider &&
          typeof p.registration === 'string' &&
          /^[a-zA-Z0-9_:-]{30,4096}$/.test(p.registration),
        'Invalid registration',
      )
      await exec(
        'UPDATE phones SET registration=? WHERE device=? AND binding=?',
        p.registration,
        device,
        p.binding,
      )
    }
    if (Date.now() - latestCheck >= 900000) {
      if (!checkPending)
        checkPending = schedule()
          .then(() => {
            latestCheck = Date.now()
          })
          .finally(() => {
            checkPending = null
          })
      await checkPending
    }
    const ack = Array.isArray(p.ack) ? p.ack.slice(-50) : []
    return transaction(async () => {
      for (const event of ack)
        if (typeof event === 'string')
          await exec('UPDATE alerts SET sent=1 WHERE device=? AND event=?', device, event)
      const rows = await all(
        query + ' AND t.device=? AND p.binding=? AND t.sent=0 ORDER BY t.created LIMIT 50',
        Date.now(),
        Date.now() - dayMs,
        device,
        p.binding,
      )
      const items = []
      for (const r of rows)
        if (valid(r)) items.push(packet(r))
        else await exec('UPDATE alerts SET sent=1 WHERE device=? AND event=?', device, r.event)
      return { items }
    })
  }
  let running
  async function deliver() {
    const now = Date.now()
    const rows = await all(
      query +
        ' AND p.registration IS NOT NULL AND t.sent=0 AND t.tries<6 AND t.next_try<=? ORDER BY t.created LIMIT 100',
      now,
      now - dayMs,
      now,
    )
    for (const r of rows) {
      const claim = await exec(
        'UPDATE alerts SET next_try=?,tries=tries+1 WHERE device=? AND event=? AND sent=0 AND next_try<=?',
        Date.now() + 60000 * Math.pow(2, r.tries),
        r.device,
        r.event,
        now,
      )
      if (!(store.db.postgres ? claim : claim.changes)) continue
      try {
        const current = await get(
          query + ' AND t.device=? AND t.event=? AND t.sent=0',
          Date.now(),
          Date.now() - dayMs,
          r.device,
          r.event,
        )
        if (!current) continue
        if (valid(current) && current.registration) {
          const result = await provider.send(current.registration, packet(current))
          if (result === 'invalid') {
            await exec(
              'UPDATE phones SET registration=NULL WHERE device=? AND registration=?',
              r.device,
              current.registration,
            )
            continue
          }
        } else if (!current.registration) continue
        await exec('UPDATE alerts SET sent=1 WHERE device=? AND event=?', r.device, r.event)
      } catch {
        console.warn('Phone alert deferred')
      }
    }
  }
  async function flush() {
    if (!provider) return
    if (!running)
      running = deliver().finally(() => {
        running = null
      })
    return running
  }
  return { register, poll, schedule, flush, admin, enqueue }
}
