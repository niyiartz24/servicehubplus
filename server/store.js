import { planInfo, activeClients } from './platform.js'
import { database } from './database.js'
import { randomUUID, randomBytes, createHash } from 'node:crypto'
import { check, workspace, reminders, today, stateFor, byId, notify, act } from '../shared/model.js'
export const id = () => randomUUID()
export const secret = () => randomBytes(32).toString('base64url')
export const digest = (value) => createHash('sha256').update(value).digest('hex')
export async function openStore(filename, databaseUrl, namespace) {
  const db = await database(filename, databaseUrl, namespace)
  const { get, exec, all, transaction, lock, postgres } = db
  const hooks = {}
  async function write(b, uid, op) {
    const previous = await get(
      postgres
        ? "SELECT body::jsonb #>> '{events,0,id}' AS first FROM businesses WHERE bid=?"
        : "SELECT json_extract(body,'$.events[0].id') AS first FROM businesses WHERE bid=?",
      b.id,
    )
    {
      for (const e of b.events) {
        if (e.id === previous?.first) break
        await hooks.event?.(b, e, uid, op)
        await exec(
          `INSERT INTO outbound(uid,bid,event,section)
          SELECT p.uid,p.bid,?,? FROM preferences p JOIN members m ON p.bid=m.bid AND p.uid=m.uid
          WHERE p.bid=? AND (m.role='owner' OR m.clientId=?) ON CONFLICT DO NOTHING`,
          e.id,
          e.section,
          b.id,
          e.clientId,
        )
      }
    }
    b.revision++
    await exec('UPDATE businesses SET body=? WHERE bid=?', JSON.stringify(b), b.id)
    await exec('INSERT INTO audit VALUES (?,?,?,?,?)', Date.now(), b.id, uid, op, b.revision)
  }
  async function accessFor(bid) {
    const r = await get('SELECT * FROM business_access WHERE bid=?' + lock, bid)
    check(r, 'Business unavailable', 404)
    const access = planInfo(r)
    check(
      access.status === 'Active',
      access.status === 'Pending'
        ? 'Business pending approval'
        : 'Business suspended. Contact SynthaxLab.',
      423,
    )
    return access
  }
  async function read(bid, requireActive = true) {
    if (requireActive) await accessFor(bid)
    const row = await get('SELECT body FROM businesses WHERE bid=?' + lock, bid)
    check(row, 'Business unavailable', 404)
    const b = JSON.parse(row.body)
    if (requireActive && reminders(b, today(), id)) await write(b, 'system', 'reminders')
    return b
  }
  async function create(uid, name, status = 'Active') {
    const b = workspace(id(), name)
    await exec('INSERT INTO businesses VALUES (?,?)', b.id, JSON.stringify(b))
    await exec("INSERT INTO members VALUES (?,?,'owner',NULL)", b.id, uid)
    await exec(
      'INSERT INTO business_access(bid,status,changed) VALUES(?,?,?)',
      b.id,
      status,
      Date.now(),
    )
    await write(b, uid, 'created')
    await hooks.admin?.(b.id, 'business-' + b.id, 'New business registered')
    return b.id
  }
  async function session(uid) {
    const token = secret()
    await exec('DELETE FROM sessions WHERE expires<=?', Date.now())
    await exec('INSERT INTO sessions VALUES(?,?,?)', digest(token), uid, Date.now() + 7 * 86400000)
    return token
  }
  async function account(token) {
    const a = await get(
      'SELECT a.uid,a.email FROM sessions s JOIN accounts a ON a.uid=s.uid WHERE s.hash=? AND s.expires>?',
      digest(token),
      Date.now(),
    )
    check(a, 'Sign in again', 401)
    return a
  }
  async function list(uid) {
    return await all(
      postgres
        ? "SELECT m.bid AS id,m.role,x.status,CASE WHEN m.role='owner' THEN x.reason ELSE '' END AS reason,b.body::jsonb->>'name' AS name FROM members m JOIN businesses b ON b.bid=m.bid JOIN business_access x ON x.bid=b.bid WHERE uid=?"
        : "SELECT m.bid AS id,m.role,x.status,CASE WHEN m.role='owner' THEN x.reason ELSE '' END AS reason,json_extract(b.body,'$.name') AS name FROM members m JOIN businesses b ON b.bid=m.bid JOIN business_access x ON x.bid=b.bid WHERE uid=?",
      uid,
    )
  }
  async function scope(uid, bid) {
    const who = await get(
      'SELECT uid,role,clientid AS "clientId" FROM members WHERE uid=? AND bid=?',
      uid,
      bid,
    )
    check(who, 'Business unavailable', 403)
    const access = await accessFor(bid)
    const b = await read(bid, false)
    if (reminders(b, today(), id)) await write(b, 'system', 'reminders')
    if (who.role === 'client')
      check(byId(b.clients, who.clientId).enabled, 'Client access is paused', 403)
    return { b, who, access }
  }
  async function invite(b, who, clientId) {
    check(who.role === 'owner', 'Owners only', 403)
    const c = byId(b.clients, clientId)
    check(c.enabled && !c.linked, 'This client cannot be invited')
    const code = secret()
    await exec(
      'INSERT INTO invites VALUES(?,?,?,?,?) ON CONFLICT(bid,clientid) DO UPDATE SET hash=excluded.hash,email=excluded.email,expires=excluded.expires',
      digest(code),
      b.id,
      c.id,
      c.email,
      Date.now() + 86400000,
    )
    return code
  }
  async function join(a, code) {
    const hash = digest(code)
    const r = await get(
      'SELECT bid, clientid AS "clientId" FROM invites WHERE hash=? AND email=? AND expires>?' +
        lock,
      hash,
      a.email,
      Date.now(),
    )
    check(r, 'Invalid or expired invitation for this email', 403)
    const b = await read(r.bid),
      client = byId(b.clients, r.clientId)
    check(
      client.enabled && client.email === a.email && !client.linked,
      'Invitation unavailable',
      403,
    )
    check(
      !(await get('SELECT uid FROM members WHERE bid=? AND uid=?', b.id, a.uid)),
      'You already belong to this business',
    )
    await exec("INSERT INTO members VALUES (?,?,'client',?)", b.id, a.uid, client.id)
    await exec('DELETE FROM invites WHERE hash=?', hash)
    client.linked = true
    notify(
      b,
      id(),
      'Client portal connected · ' + client.name,
      null,
      'Clients',
      today(),
      client.id,
      'Client joined',
    )
    await write(b, a.uid, 'join')
    return b.id
  }
  async function mutate(a, bid, op, p, rev, destination) {
    const { b, who, access } = await scope(a.uid, bid)
    check(b.revision === rev, 'This business changed. Refresh and try again.', 409)
    let code, charge
    if (op === 'invite') code = await invite(b, who, p.id)
    else {
      if (op === 'checkout' && destination !== undefined) {
        check(destination, 'Checkout unavailable for this business', 403)
        check(who.role === 'client', 'Only the billed client can pay this invoice', 403)
      }
      const before = activeClients(b)
      const result = act(b, who, op, p, id)
      if (access.limit !== null && activeClients(b) > access.limit && activeClients(b) > before)
        check(
          false,
          'Free includes 10 active clients. Pause a client or request Premium under More.',
          422,
        )
      if (op === 'checkout') {
        charge = {
          ref: result.ref,
          email: byId(b.clients, result.clientId).email,
          amount: result.amount,
        }
        await exec(
          'INSERT INTO charges(ref,bid) VALUES (?,?) ON CONFLICT DO NOTHING',
          charge.ref,
          b.id,
        )
        if (destination) {
          // One reference keeps its original fee even across retries, upgrades and expiry.
          if (!result.live) {
            result.live = true
            result.checkoutPlan = access.plan
            result.commission =
              access.plan === 'Premium' ? 0 : Math.floor((result.amount + 50) / 100)
          }
          charge.commission = result.commission
          await exec(
            'INSERT INTO checkout_routes(ref,destination,payer) VALUES(?,?,?) ON CONFLICT DO NOTHING',
            charge.ref,
            destination,
            charge.email,
          )
          const saved = await get(
            'SELECT destination,payer FROM checkout_routes WHERE ref=?',
            charge.ref,
          )
          check(
            saved.destination === destination && saved.payer === charge.email,
            'Payment destination changed. Contact support before paying.',
            409,
          )
        }
      }
      reminders(b, today(), id)
    }
    await write(b, a.uid, op)
    return { state: stateFor(b, who), code, charge }
  }
  async function tick() {
    for (const row of await all("SELECT bid FROM business_access WHERE status='Active'"))
      await transaction(() => read(row.bid))
  }
  return {
    db,
    hooks,
    exec,
    get,
    all,
    transaction,
    write,
    read,
    create,
    session,
    account,
    list,
    scope,
    invite,
    join,
    mutate,
    tick,
  }
}
