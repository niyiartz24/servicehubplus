import { test } from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPairSync } from 'node:crypto'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { firebase } from '../server/push.js'
const project = 'studio-test',
  sender = '12345678900',
  appId = '1:' + sender + ':android:abcdef00',
  apiKey = 'AIza' + 'x'.repeat(35)
const env = {
  FCM_PROJECT_ID: project,
  FCM_APP_ID: appId,
  FCM_SENDER_ID: sender,
  FCM_API_KEY: apiKey,
}
function probe(input) {
  const logs = []
  const result = firebase(
    input,
    () => assert.fail('No external calls during startup'),
    (s) => logs.push(s),
  )
  assert.doesNotMatch(logs.join(''), /AIza|BEGIN PRIVATE|secret-value|studio-test|12345678900/)
  return { result, logs: logs.join('') }
}
test('Unset, partial, swapped or inconsistent settings do not crash startup or leak values', () => {
  assert.deepEqual(probe({}), { result: null, logs: '' })
  for (const [name, value] of Object.entries({
    FCM_PROJECT_ID: 'Name +',
    FCM_APP_ID: 'com.wrong.app',
    FCM_API_KEY: 'secret-value',
    FCM_SENDER_ID: '0000',
    GOOGLE_APPLICATION_CREDENTIALS: '',
  })) {
    const { logs, result } = probe({ ...env, [name]: value })
    assert.equal(result, null)
    assert.ok(logs.includes(name))
  }
  assert.match(
    probe({ ...env, GOOGLE_APPLICATION_CREDENTIALS: '/missing/private-file' }).logs,
    /unreadable/,
  )
})
test('Existing env setup and Android client JSON resolve to the same four public fields', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'hub-fcm-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const file = join(dir, 'admin.json'),
    client = join(dir, 'android.json')
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
  const key = {
    project_id: project,
    type: 'service_account',
    client_email: 'example@studio-test.iam.gserviceaccount.com',
    private_key: privateKey.export({ format: 'pem', type: 'pkcs8' }),
  }
  const set = (k) => writeFileSync(file, JSON.stringify(k), { mode: 0o600 })
  const cfg = { ...env, FCM_PROJECT_ID: ' "studio-test" ', GOOGLE_APPLICATION_CREDENTIALS: file }
  set(key)
  assert.deepEqual(probe(cfg).result.config, { project, appId, apiKey, sender })
  const files = { FCM_ANDROID_CONFIG_FILE: client, GOOGLE_APPLICATION_CREDENTIALS: file }
  assert.match(probe(files).logs, /FCM_ANDROID_CONFIG_FILE/)
  const json = {
    project_info: { project_id: project, project_number: sender },
    client: [{ client_info: { android_client_info: { package_name: 'other' } } }],
  }
  writeFileSync(client, JSON.stringify(json))
  assert.match(probe(files).logs, /no Android client/)
  json.client.push({
    client_info: {
      mobilesdk_app_id: appId,
      android_client_info: { package_name: 'com.synthaxlab.servicehubplus.pilot' },
    },
    api_key: [{ current_key: apiKey }],
  })
  writeFileSync(client, JSON.stringify(json))
  assert.deepEqual(probe({ ...files, FCM_APP_ID: 'bad' }).result.config, {
    project,
    appId,
    apiKey,
    sender,
  })
  set({ ...key, project_id: 'another' })
  assert.match(probe(files).logs, /differs/)
  set({ ...key, private_key: 'secret-value' })
  assert.match(probe(files).logs, /private_key/)
  set(json)
  assert.match(probe(files).logs, /service account key/)
  writeFileSync(file, 'bad-json')
  assert.match(probe(files).logs, /invalid JSON/)
})
