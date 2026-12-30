import { connectionString } from './database.js'

export function liveTarget(url, name) {
  if (!/^servicehub_live(?:_[a-z0-9_]+)?$/.test(name || '') || name.length > 63)
    throw Error('Invalid live database name')
  const to = new URL(connectionString(url))
  // Allow switching databases only on the same verified host, without query overrides.
  if (to.searchParams.has('database') || to.searchParams.has('dbname'))
    throw Error('Specify the database in the path')
  to.pathname = '/' + name
  return to.href
}

export function activeDatabase(env = process.env) {
  if ((env.PAYMENT_MODE || 'test').trim() === 'live' && env.LIVE_DATABASE_NAME)
    return liveTarget(env.DATABASE_URL, env.LIVE_DATABASE_NAME)
  return env.DATABASE_URL
}
