// Operator-only, one-way import. No HTTP route. Deployment must explicitly opt in.
import { Client } from 'pg'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { isDeepStrictEqual } from 'node:util'
import { connectionString, ddl } from './database.js'
import { workspace, email } from '../shared/model.js'

class ImportError extends Error {}
export function safeFailure(e) {
  if (e instanceof ImportError) return e.message
  return /^[A-Z0-9]{5}$/.test(e?.code || '') ? e.code : 'Check database access and data integrity'
}
function requireValid(ok, message) {
  if (!ok) throw new ImportError(message)
}
function cleanClient(c) {
  requireValid(
    c &&
      typeof c.id === 'string' &&
      c.id &&
      typeof c.enabled === 'boolean' &&
      typeof c.name === 'string' &&
      c.name &&
      email(c.email) === c.email &&
      (c.linked == null || typeof c.linked === 'boolean'),
    'Invalid client profile',
  )
  const result = { id: c.id, name: c.name, email: c.email, enabled: c.enabled, linked: !!c.linked }
  for (const field of ['at', 'contact', 'phone', 'internal']) {
    requireValid(c[field] == null || typeof c[field] === 'string', 'Invalid client field')
    result[field] = c[field] ?? ''
  }
  return result
}

export function cleanBusiness(row) {
  const b = JSON.parse(row.body)
  requireValid(
    b.id === row.bid &&
      Array.isArray(b.clients) &&
      Array.isArray(b.payments) &&
      Array.isArray(b.invoices) &&
      Array.isArray(b.requests),
    'Incompatible business record',
  )
  requireValid(!b.payments.some((p) => p.live), 'Source contains live payments')
  const clean = workspace(b.id, b.name)
  clean.clients = b.clients.map(cleanClient)
  requireValid(
    new Set(clean.clients.map((c) => c.id)).size === clean.clients.length,
    'Duplicate client ID',
  )
  requireValid(Number.isSafeInteger(b.tax) && b.tax >= 0 && b.tax <= 10000, 'Invalid tax rate')
  clean.tax = b.tax
  return { bid: row.bid, body: JSON.stringify(clean) }
}

const tables = {
  accounts: 'uid,email,salt,pwd',
  verified_accounts: 'uid,verified',
  businesses: 'bid,body',
  members: 'bid,uid,role,clientid',
  business_access: 'bid,status,tier,until_ms,reason,changed,version',
}
const emptyTables = [
  'sessions',
  'admin_sessions',
  'invites',
  'recovery',
  'email_proofs',
  'phones',
  'alerts',
  'preferences',
  'charges',
  'checkout_routes',
  'outbound',
  'audit',
  'moderation_log',
]
const identifier = /^[a-z][a-z0-9_]{0,62}$/
async function readRows(client) {
  const result = {}
  for (const [table, columns] of Object.entries(tables)) {
    const order = table === 'members' ? 'bid,uid' : columns.split(',')[0]
    result[table] = (
      await client.query('SELECT ' + columns + ' FROM ' + table + ' ORDER BY ' + order)
    ).rows
  }
  return result
}
function validate(rows) {
  const byUid = new Map(rows.accounts.map((a) => [a.uid, a]))
  const businesses = new Map(rows.businesses.map((b) => [b.bid, JSON.parse(b.body)]))
  requireValid(
    businesses.size > 0 && rows.accounts.length > 0,
    'No pilot workspaces or accounts found',
  )
  requireValid(
    rows.business_access.length === businesses.size &&
      rows.business_access.every(
        (a) =>
          businesses.has(a.bid) &&
          ['Active', 'Suspended', 'Pending'].includes(a.status) &&
          ['Free', 'Premium'].includes(a.tier),
      ),
    'Invalid business access',
  )
  const owners = new Set(),
    linked = new Set(),
    users = new Set()
  for (const m of rows.members) {
    const b = businesses.get(m.bid),
      account = byUid.get(m.uid)
    requireValid(b && account, 'Orphaned membership')
    users.add(m.uid)
    if (m.role === 'owner') {
      requireValid(!owners.has(m.bid) && m.clientid === null, 'Invalid ownership')
      owners.add(m.bid)
    } else {
      const c = b.clients.find((c) => c.id === m.clientid)
      requireValid(
        m.role === 'client' && c?.linked && account.email === c.email,
        'Client membership mismatch',
      )
      linked.add(c)
    }
  }
  const clients = [...businesses.values()].flatMap((b) => b.clients)
  requireValid(
    owners.size === businesses.size && users.size === byUid.size,
    'Incomplete membership',
  )
  requireValid(
    clients.every((c) => c.linked === linked.has(c)),
    'Missing client login link',
  )
  return {
    businesses: businesses.size,
    accounts: byUid.size,
    verified: rows.verified_accounts.length,
    clients: clients.length,
    linkedClients: linked.size,
    memberships: rows.members.length,
  }
}

// Takes separate connections. A repeatable read on the pilot never updates or deletes rows.
// The target schema, live marker, data and consistency checks commit atomically.
export async function migrate(source, target, { apply = false } = {}) {
  await source.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY')
  try {
    await source.query('SET LOCAL search_path TO pg_catalog, servicehub')
    const mode = (
      await source.query('SELECT mode FROM servicehub.payment_environment WHERE slot=1')
    ).rows[0]
    requireValid(mode?.mode === 'test', 'Pilot must be marked test')
    requireValid(
      !(await source.query('SELECT 1 FROM checkout_routes LIMIT 1')).rowCount,
      'Unexpected live routes in pilot',
    )
    const rows = await readRows(source)
    const other = { projects: 0, services: 0, plans: 0, domains: 0, tickets: 0 }
    const excluded = {
      invoices: 0,
      payments: 0,
      requests: 0,
      charges: Number((await source.query('SELECT count(*) FROM charges')).rows[0].count),
    }
    rows.businesses = rows.businesses.map((row) => {
      const b = JSON.parse(row.body)
      const cleaned = cleanBusiness(row)
      for (const key of Object.keys(other)) other[key] += b[key]?.length || 0
      for (const key of ['invoices', 'payments', 'requests']) excluded[key] += b[key].length
      return cleaned
    })
    const totals = validate(rows)
    if (!target) {
      requireValid(!apply, 'Target required')
      return { stage: 'inventory', totals, excluded, other }
    }
    const db = async (c) => (await c.query('SELECT current_database() AS name')).rows[0].name
    requireValid((await db(source)) !== (await db(target)), 'Use a different database')
    await target.query('BEGIN')
    try {
      await target.query("SET LOCAL lock_timeout = '5s'")
      await target.query('SET LOCAL search_path TO pg_catalog')
      requireValid(
        !(await target.query("SELECT 1 FROM pg_namespace WHERE nspname='servicehub'")).rowCount,
        'Destination already has ServiceHub data or schema',
      )
      requireValid(
        !(
          await target.query(`SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
        WHERE n.nspname NOT IN ('pg_catalog','information_schema') AND n.nspname NOT LIKE 'pg_%'
        AND c.relkind IN ('r','p','v','m','f','S') LIMIT 1`)
        ).rowCount,
        'Destination is not empty',
      )
      await target.query('CREATE SCHEMA servicehub')
      await target.query('SET LOCAL search_path TO servicehub, pg_catalog')
      await target.query(ddl)
      await target.query("INSERT INTO payment_environment(slot,mode) VALUES(1,'live')")
      for (const [table, columns] of Object.entries(tables)) {
        const fields = columns.split(',')
        const params = fields.map((_, i) => '$' + (i + 1)).join(',')
        for (const row of rows[table])
          await target.query(
            'INSERT INTO ' + table + '(' + columns + ') VALUES(' + params + ')',
            fields.map((k) => row[k]),
          )
      }
      const copy = await readRows(target)
      requireValid(isDeepStrictEqual(rows, copy), 'Destination differs from selected pilot records')
      requireValid(isDeepStrictEqual(validate(copy), totals), 'Destination account totals differ')
      const empty = await target.query(
        emptyTables.map((table) => 'SELECT 1 FROM ' + table).join(' UNION ALL ') + ' LIMIT 1',
      )
      requireValid(!empty.rowCount, 'Unexpected transaction or session records')
      await target.query(apply ? 'COMMIT' : 'ROLLBACK')
      return { stage: apply ? 'copied' : 'rehearsal rolled back', totals, excluded }
    } catch (e) {
      await target.query('ROLLBACK').catch(() => {})
      throw e
    }
  } finally {
    await source.query('ROLLBACK').catch(() => {})
  }
}
export async function runImport(url, targetName, action) {
  requireValid(
    ['inventory', 'rehearse', 'apply'].includes(action),
    'Choose inventory, rehearse or apply',
  )
  const from = new URL(connectionString(url))
  const source = new Client({
    connectionString: from.href,
    enableChannelBinding: true,
    connectionTimeoutMillis: 15000,
  })
  let target
  try {
    await source.connect()
    if (action === 'inventory') {
      const report = await migrate(source)
      const permission = await source.query(
        'SELECT rolcreatedb AS can_create FROM pg_catalog.pg_roles WHERE rolname=current_user',
      )
      return {
        ...report,
        neon: from.hostname.endsWith('.neon.tech'),
        canCreate: permission.rows[0]?.can_create === true,
      }
    }
    if (action !== 'inventory') {
      requireValid(
        typeof targetName === 'string' &&
          identifier.test(targetName) &&
          targetName.startsWith('servicehub_live'),
        'Invalid live database name',
      )
      const to = new URL(from)
      to.pathname = '/' + targetName
      target = new Client({
        connectionString: to.href,
        enableChannelBinding: true,
        connectionTimeoutMillis: 15000,
      })
      await target.connect()
    }
    return await migrate(source, target, { apply: action === 'apply' })
  } finally {
    await target?.end()
    await source.end()
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const action = process.argv[2] || 'inventory'
  try {
    console.log(
      JSON.stringify(
        await runImport(process.env.DATABASE_URL, process.env.LIVE_DATABASE_NAME, action),
      ),
    )
  } catch (e) {
    // Database errors can include row contents, connection details or secrets.
    console.error(
      'Account migration stopped. Verify source, target, access and data integrity.',
      safeFailure(e),
    )
    process.exitCode = 1
  }
}
