import { randomInt, timingSafeEqual } from 'node:crypto'
import { check, email } from '../shared/model.js'
import { digest, secret } from './store.js'

export function verification(store, deliver, adminEmail) {
  const { get, exec, transaction, db } = store
  const isAdmin = (a) => !!adminEmail && a.email === adminEmail
  async function send(addr, purpose) {
    const address = email(addr)
    check(deliver, 'Email verification is not configured. Contact SynthaxLab.', 503)
    const code = String(randomInt(10000000, 100000000))
    const hash = digest([address, purpose, code].join('|'))
    const now = Date.now()
    await transaction(async () => {
      await exec('DELETE FROM email_proofs WHERE issued<?', now - 600000)
      const updated = await exec(
        'INSERT INTO email_proofs(address,purpose,challenge,issued) VALUES(?,?,?,?) ON CONFLICT(address,purpose) DO UPDATE SET challenge=excluded.challenge,issued=excluded.issued,attempts=0 WHERE email_proofs.issued<=?',
        address,
        purpose,
        hash,
        now,
        now - 60000,
      )
      check(
        (db.postgres ? updated : updated.changes) === 1,
        'Wait 60 seconds before requesting another code.',
        429,
      )
    })
    const description = purpose.startsWith('admin/')
      ? 'open the SynthaxLab admin dashboard'
      : purpose === 'signup'
        ? 'finish creating a ServiceHub+ account'
        : 'verify your ServiceHub+ email'
    try {
      await deliver(
        address,
        'Your ServiceHub+ verification code',
        'Use ' +
          code +
          ' to ' +
          description +
          '. This code expires in 10 minutes. Never share it. If you did not request it, ignore this message.',
        secret(),
      )
    } catch {
      await exec(
        'DELETE FROM email_proofs WHERE address=? AND purpose=? AND challenge=?',
        address,
        purpose,
        hash,
      )
      check(false, 'Could not deliver your verification email. Please try again.', 503)
    }
    return { sent: true }
  }
  async function consume(address, purpose, code) {
    const ok = await transaction(async () => {
      const row = await get(
        'SELECT * FROM email_proofs WHERE address=? AND purpose=?' + db.lock,
        address,
        purpose,
      )
      if (!row || Number(row.issued) + 600000 <= Date.now() || row.attempts >= 5) return false
      const candidate = digest([address, purpose, String(code || '').trim()].join('|'))
      if (!timingSafeEqual(Buffer.from(candidate), Buffer.from(row.challenge))) {
        await exec(
          'UPDATE email_proofs SET attempts=attempts+1 WHERE address=? AND purpose=?',
          address,
          purpose,
        )
        return false
      }
      await exec('DELETE FROM email_proofs WHERE address=? AND purpose=?', address, purpose)
      return true
    })
    check(ok, 'Incorrect or expired code. Request a new code if needed.', 400)
  }
  const mark = (uid) =>
    exec('INSERT INTO verified_accounts VALUES(?,?) ON CONFLICT(uid) DO NOTHING', uid, Date.now())
  const verified = async (uid) =>
    !!(await get('SELECT uid FROM verified_accounts WHERE uid=?', uid))
  async function admin(a, token) {
    check(isAdmin(a), 'Administrator access required.', 403)
    check(
      await get(
        'SELECT hash FROM admin_sessions WHERE hash=? AND expires>?',
        digest(token),
        Date.now(),
      ),
      'Verify your admin session again.',
      428,
    )
  }
  async function unlock(a, token, code) {
    check(isAdmin(a), 'Administrator access required.', 403)
    await consume(a.email, 'admin/' + digest(token), code)
    await transaction(async () => {
      await mark(a.uid)
      await exec(
        'INSERT INTO admin_sessions VALUES(?,?) ON CONFLICT(hash) DO UPDATE SET expires=excluded.expires',
        digest(token),
        Date.now() + 1800000,
      )
    })
    return { unlocked: true }
  }
  return { send, consume, verified, mark, admin, unlock, isAdmin }
}
