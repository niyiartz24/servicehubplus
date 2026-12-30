import { randomBytes } from 'node:crypto'
import { check, txt, email } from '../shared/model.js'
import { digest } from './store.js'
export function mailer({ key, from, http = fetch } = {}) {
  if (!key || !from) return null
  return async (to, subject, text, idem) => {
    const res = await http('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + key,
        'Content-Type': 'application/json',
        'Idempotency-Key': idem,
      },
      body: JSON.stringify({ from, to: [to], subject, text }),
      signal: AbortSignal.timeout(9000),
    })
    check(res.ok, 'Email delivery failed', 502)
  }
}
export function messages(store, deliver) {
  const { exec, get, all } = store
  async function begin(input) {
    check(deliver, 'Contact the business for help. Email delivery is not configured.', 503)
    const address = email(input.email)
    const a = await get('SELECT uid FROM accounts WHERE email=?', address)
    if (input.lookup) {
      const query = txt(input.lookup, 'Project name or domain', 240)
        .toLowerCase()
        .replace(/^https?:\/\//, '')
        .replace(/\/$/, '')
      if (a) {
        const match = (
          await all(
            'SELECT b.body,m.role,m.clientid AS "clientId" FROM businesses b JOIN members m ON b.bid=m.bid WHERE m.uid=?',
            a.uid,
          )
        ).some((m) =>
          JSON.parse(m.body).projects.some(
            (p) =>
              (m.role === 'owner' || p.clientId === m.clientId) &&
              (p.name.toLowerCase() === query ||
                p.url
                  .toLowerCase()
                  .replace(/^https?:\/\//, '')
                  .split('/')[0] === query),
          ),
        )
        if (match)
          deliver(
            address,
            'Your ServiceHub+ project',
            'Sign in to the ServiceHub+ mobile app with this email, then open Workspaces to choose your business. Use Forgot password if you need to reset access.',
            randomBytes(16).toString('hex'),
          ).catch(() => {})
      }
    } else if (a) {
      const code = randomBytes(18).toString('base64url')
      await exec(
        'INSERT INTO recovery VALUES (?,?,?) ON CONFLICT(uid) DO UPDATE SET hash=excluded.hash,expires=excluded.expires',
        digest(code),
        a.uid,
        Date.now() + 900000,
      )
      deliver(
        address,
        'Reset your ServiceHub+ password',
        'Enter this single-use code in ServiceHub+ within 15 minutes. If you did not request this, ignore the message.\n\n' +
          code,
        digest(code),
      ).catch(() => {})
    }
    return { ok: true }
  }
  async function reset(input, salt, pwd) {
    const hash = digest(txt(input.code, 'Reset code', 60))
    await store.transaction(async () => {
      const r = await get(
        'SELECT uid FROM recovery WHERE hash=? AND expires>?' + store.db.lock,
        hash,
        Date.now(),
      )
      check(r, 'Invalid or expired code')
      await exec('UPDATE accounts SET salt=?,pwd=? WHERE uid=?', salt, pwd, r.uid)
      await exec('DELETE FROM recovery WHERE uid=?', r.uid)
      await exec('DELETE FROM sessions WHERE uid=?', r.uid)
    })
  }
  async function subscribed(uid, bid) {
    return !!(await get('SELECT uid FROM preferences WHERE uid=? AND bid=?', uid, bid))
  }
  async function set(uid, bid, on) {
    check(deliver, 'Email delivery is unavailable', 503)
    await store.scope(uid, bid)
    if (on === true)
      await exec('INSERT INTO preferences VALUES (?,?) ON CONFLICT DO NOTHING', uid, bid)
    else await exec('DELETE FROM preferences WHERE uid=? AND bid=?', uid, bid)
  }
  let working = false
  async function flush() {
    if (!deliver || working) return
    working = true
    try {
      const jobs =
        await all(`SELECT o.*,a.email,m.role,m.clientid AS "clientId",b.body FROM outbound o
       JOIN accounts a ON a.uid=o.uid JOIN members m ON m.uid=o.uid AND m.bid=o.bid
       JOIN businesses b ON b.bid=m.bid JOIN business_access x ON x.bid=b.bid WHERE x.status='Active' AND o.tries<5 ORDER BY o.tries, o.event LIMIT 20`)
      for (const j of jobs) {
        const args = [j.uid, j.bid, j.event]
        try {
          const b = JSON.parse(j.body)
          if (
            (await subscribed(j.uid, j.bid)) &&
            (j.role === 'owner' || b.clients.some((c) => c.id === j.clientId && c.enabled))
          ) {
            await deliver(
              j.email,
              'ServiceHub+ · ' + j.section,
              'There is a new ' +
                j.section.toLowerCase() +
                ' update for ' +
                b.name +
                '. Sign in to ServiceHub+ for details.',
              j.event + '-' + j.uid,
            )
          }
          await exec('DELETE FROM outbound WHERE uid=? AND bid=? AND event=?', ...args)
        } catch {
          await exec('UPDATE outbound SET tries=tries+1 WHERE uid=? AND bid=? AND event=?', ...args)
        }
      }
    } finally {
      working = false
    }
  }
  return { begin, reset, set, subscribed, flush }
}
