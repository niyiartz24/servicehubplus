import { writeFileSync } from 'node:fs'
try {
  writeFileSync(
    '.env',
    'HOST=127.0.0.1\nPORT=4780\nDB_FILE=servicehub.sqlite\nLOCAL_MAIL=console\nSUPER_ADMIN_EMAIL=admin@example.test\nAPPROVAL_MODE=auto\n',
    { flag: 'wx', mode: 0o600 },
  )
  console.log(
    'Local pilot ready. Use admin@example.test for admin access. Read simulated emails in this terminal.',
  )
} catch (error) {
  if (error.code !== 'EEXIST') throw error
  console.log('Existing .env retained. Check it against .env.example.')
}
