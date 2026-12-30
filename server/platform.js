import { check, txt } from '../shared/model.js'
import { randomUUID } from 'node:crypto'
export const FREE_LIMIT = 10
export const premiumPrice = 4500
export const activeClients = (b) => b.clients.filter((c) => c.enabled).length
export function planInfo(r, now = Date.now()) {
  const premium = r.tier === 'Premium' && Number(r.until_ms) > now
  return {
    status: r.status,
    plan: premium ? 'Premium' : 'Free',
    until: Number(r.until_ms),
    requestAt: Number(r.requested),
    limit: premium ? null : FREE_LIMIT,
    version: r.version,
    reason: r.reason,
    changed: Number(r.changed),
  }
}
export function plusMonth(base) {
  const d = new Date(base),
    day = d.getUTCDate()
  d.setUTCDate(1)
  d.setUTCMonth(d.getUTCMonth() + 1)
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()
  d.setUTCDate(Math.min(last, day))
  return d.getTime()
}
export function platform(store) {
  const { exec, all, get, transaction, db } = store
  const record = async (bid, actor, action, reason = '') =>
    exec(
      'INSERT INTO moderation_log VALUES(?,?,?,?,?,?)',
      randomUUID(),
      bid,
      actor,
      action,
      reason,
      Date.now(),
    )
  const summary = async () => {
    const rows =
      await all(`SELECT x.*,a.email,${db.postgres ? "b.body::jsonb->>'name'" : "json_extract(b.body,'$.name')"} AS name,
  ${db.postgres ? "(SELECT count(*) FROM jsonb_array_elements(b.body::jsonb->'clients') c WHERE c->>'enabled'='true')" : "(SELECT count(*) FROM json_each(b.body,'$.clients') c WHERE json_extract(c.value,'$.enabled')=1)"} AS count_enabled,
  v.verified FROM business_access x JOIN businesses b ON x.bid=b.bid
  JOIN members m ON m.bid=b.bid AND m.role='owner' JOIN accounts a ON m.uid=a.uid
  LEFT JOIN verified_accounts v ON a.uid=v.uid ORDER BY x.requested DESC,x.changed DESC,x.bid`)
    const history = await all(
      'SELECT bid,operation,reason,at FROM moderation_log ORDER BY at DESC LIMIT 60',
    )
    return {
      businesses: rows.map((r) => ({
        id: r.bid,
        name: r.name,
        owner: r.email,
        verified: !!r.verified,
        active: Number(r.count_enabled),
        ...planInfo(r),
      })),
      history,
      price: premiumPrice,
    }
  }
  async function manage(a, bid, p) {
    check(typeof bid === 'string', 'Select a business')
    await transaction(async () => {
      const r = await get('SELECT * FROM business_access WHERE bid=?' + db.lock, bid)
      check(r, 'Business not found', 404)
      check(r.version === p.version, 'This business changed. Refresh the dashboard.', 409)
      const now = Date.now()
      const reason = txt(p.reason, 'Reason', 240, p.action === 'suspend' || p.action === 'decline')
      switch (p.action) {
        case 'suspend':
          check(r.status === 'Active', 'Only active businesses can be suspended')
          r.status = 'Suspended'
          r.reason = reason
          break
        case 'restore':
        case 'approve':
          check(
            r.status === (p.action === 'approve' ? 'Pending' : 'Suspended'),
            'Check the current status',
          )
          r.status = 'Active'
          r.reason = ''
          break
        case 'grant':
          check(r.status === 'Active', 'Activate the business first')
          r.tier = 'Premium'
          r.requested = 0
          r.until_ms = plusMonth(Math.max(now, Number(r.until_ms)))
          break
        case 'decline':
          check(Number(r.requested) > 0, 'No request is waiting')
          r.requested = 0
          break
        case 'downgrade':
          check(planInfo(r).plan === 'Premium', 'Already on Free')
          r.tier = 'Free'
          r.until_ms = 0
          r.requested = 0
          break
        default:
          check(false, 'Choose a supported decision')
      }
      await exec(
        'UPDATE business_access SET status=?,tier=?,requested=?,until_ms=?,reason=?,changed=?,version=version+1 WHERE bid=?',
        r.status,
        r.tier,
        r.requested,
        r.until_ms,
        r.reason,
        now,
        bid,
      )
      await record(bid, a.uid, p.action, reason)
      const b = await store.read(bid, false)
      const message = {
        grant: 'Premium enabled until ' + new Date(Number(r.until_ms)).toISOString().slice(0, 10),
        decline: 'Premium request declined · ' + reason,
        downgrade: 'Plan changed to Free',
        restore: 'Workspace access restored',
        approve: 'Business approved',
        suspend: 'Workspace suspended',
      }[p.action]
      b.events.unshift({
        id: randomUUID(),
        title: message,
        at: new Date(now + 3600000).toISOString().slice(0, 10),
        section: 'Subscription',
        clientId: null,
        seen: [],
      })
      await store.write(b, a.uid, 'platform.' + p.action)
    })
    return summary()
  }
  async function subscribe(a, bid, p) {
    return transaction(async () => {
      const { who, access } = await store.scope(a.uid, bid)
      check(who.role === 'owner', 'Owners only', 403)
      check(access.version === p.version, 'Plan changed. Refresh first.', 409)
      check(['request', 'withdraw'].includes(p.action), 'Unknown subscription request')
      const submit = p.action === 'request'
      check(submit ? !access.requestAt : !!access.requestAt, 'Request already updated', 409)
      await exec(
        'UPDATE business_access SET requested=?,version=version+1,changed=? WHERE bid=?',
        submit ? Date.now() : 0,
        Date.now(),
        bid,
      )
      await record(bid, a.uid, p.action)
      if (submit)
        await store.hooks.admin?.(
          bid,
          'request-' + bid + '-' + access.version,
          'Premium upgrade requested',
        )
      return { ok: true }
    })
  }
  return { summary, manage, subscribe }
}
