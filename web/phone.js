const nativePhone = location.hostname === 'app.servicehubplus.invalid' && window.HubPhone
const phoneHost = 'https://servicehub-plus-free.onrender.com'
const phoneStatus = () => JSON.parse(nativePhone.status())
let phonePending = null,
  phoneAdminRetry = null,
  phoneTask = null,
  phoneChecking = false
const phoneOptions = {
  billing: ['Invoices and payments', 'New invoices, overdue bills and payment updates'],
  renewals: ['Renewals and service changes', '7 days, 3 days and the day before renewal'],
  support: ['Support', 'New tickets and replies'],
  business: ['Business updates', 'Client signups, subscriptions and account access'],
  admin: ['SynthaxLab admin', 'New businesses, Premium requests, expiry and settlements'],
}
function phoneSummary() {
  const s = phoneStatus()
  return !s.allowed
    ? 'Permission needed'
    : !s.uid
      ? 'Off'
      : s.firebase
        ? 'Push and background checks'
        : 'Hourly background checks'
}
function phonePanel() {
  const s = phoneStatus(),
    online = !!profile?.phone && server === phoneHost
  const current = online && s.uid === profile.phone.uid
  const choices = Object.entries(phoneOptions)
    .filter(([key]) => key !== 'admin' || profile?.admin)
    .map(
      ([key, [name, detail]]) =>
        '<label class="phoneToggle"><span><b>' +
        esc(name) +
        '</b><small>' +
        esc(detail) +
        '</small></span><input type="checkbox" name="channel" value="' +
        key +
        '" ' +
        ((current ? s.categories.includes(key) : key !== 'admin') ? 'checked' : '') +
        '></label>',
    )
    .join('')
  panel(
    'Android notifications',
    '<div class="planHero"><small>Delivery on this phone</small><h2>' +
      esc(phoneSummary()) +
      '</h2><small>' +
      (s.last ? 'Last successful check · ' + esc(accessDate(s.last)) : 'No successful checks yet') +
      '</small></div>' +
      (current && s.failed && !phoneChecking
        ? notice('The latest check did not finish. Check your connection and try again.')
        : '') +
      (online
        ? notice(
            'Alerts cover your workspaces on this phone. Android can delay checks to save battery. Sign in again at least every 7 days to keep alerts active.',
          ) +
          fields(
            'phonePrefs',
            '',
            card(choices),
            current ? 'Save preferences' : 'Enable on this phone',
          )
        : notice(
            'Connect to the ServiceHub+ v0.4 server to receive account alerts. You can still test a local notification.',
          )) +
      (current ? btn('phone:check', phoneChecking ? 'Checking…' : 'Check now') : '') +
      btn('phone:test', 'Test Android notification') +
      btn('phone:later', 'Test in background · 1 min') +
      btn('phone:settings', 'Sound, vibration and lock screen') +
      (s.uid ? btn('phone:off', 'Turn off on this phone', 'soft') : ''),
  )
}
function bridgeCall(tag, call) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      phoneTask = null
      reject(new Error('Try again after checking Android permissions.'))
    }, 45000)
    phoneTask = {
      tag,
      resolve: (v) => {
        clearTimeout(timer)
        phoneTask = null
        resolve(v)
      },
    }
    call()
  })
}
window.phoneReply = (tag, value) => {
  if (tag === 'checked') {
    const manual = phoneChecking
    phoneChecking = false
    if (manual && modal === 'Android notifications') phonePanel()
    return
  }
  if (phoneTask?.tag === tag) phoneTask.resolve(value)
}
async function phonePermission() {
  if (phoneStatus().allowed) return
  const response = await bridgeCall('permission', () => nativePhone.ask())
  if (response !== 'yes') {
    nativePhone.settings()
    throw Error('Allow ServiceHub+ notifications and try again.')
  }
}
async function enablePhone(categories, auto = false) {
  check(categories.length, 'Select at least one alert or turn notifications off.')
  check(profile?.phone && server === phoneHost, 'Connect to the ServiceHub+ 0.4 server first.')
  await phonePermission()
  const s = phoneStatus(),
    config = profile.phone.config
  const registration = config
    ? await bridgeCall('registration', () => nativePhone.messaging(JSON.stringify(config)))
    : ''
  const p = {
    categories,
    device: s.device || nativePhone.random(),
    binding: s.binding || nativePhone.random(),
    registration,
  }
  try {
    await request('/phone', { p })
  } catch (e) {
    if (e.status === 428) phoneAdminRetry = categories
    throw e
  }
  check(
    nativePhone.save(
      JSON.stringify({ ...p, config, uid: profile.phone.uid, firebase: !!registration }),
    ),
    'Could not schedule checks. Try again.',
  )
  phoneChecking = true
  nativePhone.check()
  if (!auto) {
    render()
    phonePanel()
    toast('Alert settings saved')
  }
}
async function phoneAction(key) {
  if (!nativePhone) return
  switch (key) {
    case 'later':
      await phonePermission()
      return toast(
        nativePhone.delayed()
          ? 'Go to your home screen. Expect a test alert in about a minute.'
          : 'Could not schedule the test.',
      )
    case 'test':
      await phonePermission()
      return toast(
        nativePhone.sample()
          ? 'Check your notification tray.'
          : 'Review Android notification settings.',
      )
    case 'open':
      return phonePanel()
    case 'settings':
      return nativePhone.settings()
    case 'check':
      if (!phoneChecking) {
        phoneChecking = true
        nativePhone.check()
        phonePanel()
      }
      return
    case 'off': {
      const device = phoneStatus().device
      nativePhone.clear()
      render()
      phonePanel()
      if (device && profile.phone && server === phoneHost)
        await request('/phone', { p: { device, disable: true } })
    }
  }
}
async function phoneLogin() {
  const s = phoneStatus()
  if (!profile?.phone || server !== phoneHost || (s.uid && s.uid !== profile.phone.uid)) {
    if (s.uid) nativePhone.clear()
    phonePending = null
    return
  }
  const categories = s.categories.filter((c) => c !== 'admin' || profile.admin)
  if (s.uid && !categories.length) nativePhone.clear()
  if (s.uid && s.allowed && categories.length) await enablePhone(categories, true)
  if (phonePending) await followAlert()
}
async function followAlert() {
  const m = phonePending
  if (!m || offline()) return
  phonePending = null
  if (
    !nativePhone ||
    server !== phoneHost ||
    phoneStatus().binding !== m.binding ||
    profile?.phone?.uid !== phoneStatus().uid
  )
    return
  if (m.target === 'Admin') {
    if (profile.admin) return openAdmin()
    return
  }
  setProfile(await request('/me'))
  if (!memberList.some((w) => w.id === m.bid)) return toast('That workspace is unavailable.')
  await loadBusiness(m.bid)
  if (!data) return
  if (m.target === 'Subscription' && owner) return subscriptionPage()
  if (m.target === 'Wallet' && owner) return go('Wallet')
  if (!['Invoices', 'Services', 'Clients', 'Support', 'Payments', 'Domains'].includes(m.target))
    return go('Notifications')
  const items = data[sections[m.target][0]]
  if (!items) return go('Notifications')
  go(m.target)
  if (m.record && items.some((r) => r.id === m.record)) detail(m.target, m.record)
}
window.phoneTap = (raw) => {
  try {
    phonePending = JSON.parse(raw)
  } catch {
    return
  }
  if (offline()) return toast('Sign in to view your update.')
  if (!busy) guard(followAlert)
}
window.phoneResume = () => {
  if (nativePhone && modal === 'Android notifications' && !busy) phonePanel()
}
