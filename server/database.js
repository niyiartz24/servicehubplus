import { DatabaseSync } from 'node:sqlite'
import { AsyncLocalStorage } from 'node:async_hooks'
import pg from 'pg'
import { Problem } from '../shared/model.js'

// One connection per transaction. Business rows are locked before a read-modify-write.
// SQLite is a local option only. Production startup requires a PostgreSQL URL.
export async function database(file, databaseUrl, namespace = 'servicehub') {
  const postgres = Boolean(databaseUrl)
  if (!/^servicehub(_test_[0-9a-f]+)?$/.test(namespace)) throw Error('Invalid schema')
  const ctx = new AsyncLocalStorage()
  let pool, local
  if (postgres) {
    pool = new pg.Pool({
      connectionString: connectionString(databaseUrl),
      max: 4,
      idleTimeoutMillis: 10000,
      connectionTimeoutMillis: 15000,
      enableChannelBinding: true,
    })
    pool.on('error', (e) => console.error('Idle database connection closed', e.code || e.name))
  } else {
    local = new DatabaseSync(file)
    local.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL;')
  }
  const close = async () => (postgres ? pool.end() : local.close())
  async function transaction(fn) {
    if (ctx.getStore()) return fn()
    if (!postgres) {
      let unlock
      const before = queue
      queue = new Promise((r) => {
        unlock = r
      })
      await before
      try {
        local.exec('BEGIN IMMEDIATE')
        try {
          const v = await ctx.run(local, fn)
          local.exec('COMMIT')
          return v
        } catch (e) {
          local.exec('ROLLBACK')
          throw e
        }
      } finally {
        unlock()
      }
    }
    const c = await pool.connect()
    try {
      await c.query('BEGIN')
      await c.query('SET LOCAL search_path TO pg_catalog, ' + namespace)
      const v = await ctx.run(c, fn)
      await c.query('COMMIT')
      return v
    } catch (e) {
      await c.query('ROLLBACK').catch(() => {})
      if (e.code === '23505' || e.code === '40001' || e.code === '40P01')
        throw new Problem('Record changed or already exists. Refresh and try again.', 409)
      throw e
    } finally {
      c.release()
    }
  }
  let queue = Promise.resolve()
  async function query(kind, sql, args) {
    const conn = ctx.getStore()
    if (!conn) return transaction(() => query(kind, sql, args))
    if (!postgres) return local.prepare(sql)[kind](...args)
    let pos = 0
    const result = await conn.query(
      sql.replace(/\?/g, () => '$' + ++pos),
      args,
    )
    return kind === 'get' ? result.rows[0] : kind === 'all' ? result.rows : result.rowCount
  }
  const get = (sql, ...args) => query('get', sql, args)
  const all = (sql, ...args) => query('all', sql, args)
  const exec = (sql, ...args) => query('run', sql, args)
  try {
    if (postgres) {
      await transaction(async () => {
        const c = ctx.getStore()
        await c.query('SELECT pg_advisory_xact_lock(127919856)')
        await c.query('CREATE SCHEMA IF NOT EXISTS ' + namespace)
        await c.query('SET LOCAL search_path TO ' + namespace + ', pg_catalog')
        await c.query(ddl)
      })
    } else local.exec(ddl)
  } catch (e) {
    await close()
    throw e
  }
  return { postgres, close, transaction, get, all, exec, lock: postgres ? ' FOR UPDATE' : '' }
}

export function connectionString(databaseUrl) {
  const u = new URL(databaseUrl)
  if (!['postgres:', 'postgresql:'].includes(u.protocol))
    throw Error('Expected PostgreSQL connection string')
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname)
  if (!loopback) {
    u.searchParams.set('sslmode', 'verify-full')
    for (const key of ['sslcert', 'sslkey', 'sslrootcert', 'ssl', 'uselibpqcompat', 'options'])
      u.searchParams.delete(key)
  }
  return u.toString()
}

export const ddl = `
 CREATE TABLE IF NOT EXISTS accounts(uid TEXT PRIMARY KEY,email TEXT UNIQUE NOT NULL,salt TEXT NOT NULL,pwd TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS businesses(bid TEXT PRIMARY KEY,body TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS members(bid TEXT REFERENCES businesses,uid TEXT REFERENCES accounts,role TEXT NOT NULL CHECK(role IN ('owner','client')),clientid TEXT,PRIMARY KEY(bid,uid), UNIQUE(bid,clientid));
 CREATE TABLE IF NOT EXISTS sessions(hash TEXT PRIMARY KEY,uid TEXT NOT NULL REFERENCES accounts,expires BIGINT NOT NULL);
 CREATE TABLE IF NOT EXISTS invites(hash TEXT PRIMARY KEY,bid TEXT REFERENCES businesses,clientid TEXT,email TEXT,expires BIGINT,UNIQUE(bid,clientid));
 CREATE TABLE IF NOT EXISTS charges(ref TEXT PRIMARY KEY,bid TEXT REFERENCES businesses,url TEXT);
 CREATE TABLE IF NOT EXISTS payment_environment (slot INTEGER PRIMARY KEY CHECK(slot=1), mode TEXT NOT NULL CHECK(mode IN ('live','test')));
 CREATE TABLE IF NOT EXISTS checkout_routes(ref TEXT PRIMARY KEY REFERENCES charges(ref),destination TEXT NOT NULL,payer TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS audit(at BIGINT,bid TEXT,uid TEXT,action TEXT,revision INTEGER);
 CREATE TABLE IF NOT EXISTS recovery(hash TEXT PRIMARY KEY,uid TEXT UNIQUE REFERENCES accounts,expires BIGINT);
 CREATE TABLE IF NOT EXISTS preferences(uid TEXT REFERENCES accounts,bid TEXT REFERENCES businesses,PRIMARY KEY(uid,bid));
 CREATE TABLE IF NOT EXISTS outbound(uid TEXT,bid TEXT,event TEXT,section TEXT,tries INTEGER DEFAULT 0,PRIMARY KEY(uid,bid,event));
 CREATE TABLE IF NOT EXISTS email_proofs(address TEXT NOT NULL,purpose TEXT NOT NULL,challenge TEXT NOT NULL,issued BIGINT NOT NULL,attempts INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(address,purpose));
 CREATE TABLE IF NOT EXISTS verified_accounts(uid TEXT PRIMARY KEY REFERENCES accounts,verified BIGINT NOT NULL);
 CREATE TABLE IF NOT EXISTS admin_sessions(hash TEXT PRIMARY KEY REFERENCES sessions(hash) ON DELETE CASCADE,expires BIGINT NOT NULL);
 CREATE TABLE IF NOT EXISTS business_access(bid TEXT PRIMARY KEY REFERENCES businesses,status TEXT NOT NULL DEFAULT 'Active',tier TEXT NOT NULL DEFAULT 'Free',until_ms BIGINT NOT NULL DEFAULT 0,requested BIGINT NOT NULL DEFAULT 0,reason TEXT NOT NULL DEFAULT '',changed BIGINT NOT NULL DEFAULT 0,version INTEGER NOT NULL DEFAULT 0);
 INSERT INTO business_access(bid) SELECT bid FROM businesses WHERE 1=1 ON CONFLICT DO NOTHING;
 CREATE TABLE IF NOT EXISTS moderation_log(id TEXT PRIMARY KEY,bid TEXT REFERENCES businesses,actor TEXT REFERENCES accounts,operation TEXT NOT NULL,reason TEXT NOT NULL,at BIGINT NOT NULL);
 CREATE TABLE IF NOT EXISTS phones(device TEXT PRIMARY KEY,uid TEXT NOT NULL REFERENCES accounts,session_hash TEXT NOT NULL REFERENCES sessions(hash) ON DELETE CASCADE,binding TEXT NOT NULL,registration TEXT UNIQUE,categories TEXT NOT NULL,expires BIGINT NOT NULL);
 CREATE TABLE IF NOT EXISTS alerts(device TEXT REFERENCES phones(device) ON DELETE CASCADE,event TEXT NOT NULL,bid TEXT NOT NULL,category TEXT NOT NULL,target TEXT NOT NULL,record_id TEXT NOT NULL,headline TEXT NOT NULL,created BIGINT NOT NULL,sent INTEGER NOT NULL DEFAULT 0,tries INTEGER NOT NULL DEFAULT 0,next_try BIGINT NOT NULL DEFAULT 0,PRIMARY KEY(device,event));
 CREATE INDEX IF NOT EXISTS alerts_waiting ON alerts(sent,next_try);
 CREATE INDEX IF NOT EXISTS phones_by_uid ON phones(uid);
 CREATE INDEX IF NOT EXISTS members_by_uid ON members(uid);
 CREATE INDEX IF NOT EXISTS sessions_by_expiry ON sessions(expires);`
