let signupDraft,
  profile,
  subscription,
  adminData,
  decision,
  adminGroup = 'All'
function setProfile(d) {
  profile = { phone: d.phone, admin: d.admin, verified: d.verified, email: d.email, price: d.price }
  memberList = d.businesses
}
function codePanel(kind, address) {
  const op = { signup: 'signup', admin: 'adminVerify', email: 'accountVerify' }[kind]
  panel(
    kind === 'admin' ? 'Confirm admin access' : 'Verify your email',
    notice('Enter the code sent to ' + address + '. It expires in 10 minutes.') +
      fields(
        op,
        '',
        '<label>8-digit code<input class="otp" name="code" autocomplete="one-time-code" inputmode="numeric" pattern="[0-9]{8}" maxlength="8" required placeholder="00000000"></label>',
        kind === 'signup'
          ? 'Create account'
          : kind === 'admin'
            ? 'Unlock dashboard'
            : 'Verify email',
      ) +
      btn('resend:' + kind, 'Resend code after 60 seconds', 'link'),
  )
}
async function sendProof(kind) {
  const address = kind === 'signup' ? signupDraft.email : profile.email
  await request('/' + kind + '-code', kind === 'signup' ? { email: address } : {})
  codePanel(kind, address)
}
function platformLinks() {
  if (offline() || !profile?.price) return ''
  const links =
    (owner && subscription
      ? row(
          'subscription',
          'Plans',
          'Business subscription',
          subscription.plan +
            ' · ' +
            data.clients.filter((c) => c.enabled).length +
            ' active clients',
          subscription.requestAt ? pill('Requested', 'gold') : '',
          '',
          true,
        )
      : '') +
    (!profile.verified
      ? row('resend:email', 'check', 'Verify email', profile.email, '', 'blue', true)
      : '') +
    (profile.admin
      ? row(
          'admin',
          'Settings',
          'SynthaxLab admin',
          'Businesses and Premium requests',
          '',
          'green',
          true,
        )
      : '')
  return links ? label('ServiceHub+') + card(links) : ''
}
function restrictedPage() {
  const w = memberList.find((w) => w.id === bid)
  document.body.classList.add('welcome')
  $('top').innerHTML = '<div><b>ServiceHub+</b><small>' + esc(w.name) + '</small></div>'
  $('nav').innerHTML = ''
  $('page').innerHTML =
    '<div class="hero"><span>Workspace access</span><strong>' +
    esc(w.status) +
    '</strong></div>' +
    notice(
      w.status === 'Pending'
        ? 'Your email is verified. SynthaxLab will review this business.'
        : w.reason || 'Contact the business owner or SynthaxLab for assistance.',
    ) +
    btn('refresh', 'Check status', 'primary') +
    btn('switch', 'Switch workspace') +
    (profile.admin ? btn('admin', 'SynthaxLab admin') : '') +
    btn('logout', 'Sign out')
}
function accessDate(ms) {
  return (
    new Date(ms).toLocaleString('en-GB', {
      timeZone: 'Africa/Lagos',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }) + ' WAT'
  )
}
function subscriptionPage() {
  const s = subscription,
    premium = s.plan === 'Premium',
    used = data.clients.filter((c) => c.enabled).length
  panel(
    'Business subscription',
    '<div class="planHero"><small>' +
      esc(data.name) +
      ' · ' +
      s.plan +
      '</small><strong>' +
      used +
      (premium ? '' : ' / ' + s.limit) +
      '</strong>active clients' +
      (premium
        ? '<small>Access until ' + accessDate(s.until) + '</small>'
        : '<progress max="10" value="' + Math.min(10, used) + '"></progress>') +
      '</div>' +
      (!premium && used >= 10
        ? notice(
            'Your records are safe. Pause clients to free up space or request Premium before adding more.',
          )
        : '') +
      label('Plans') +
      card(
        '<div class="offer"><div><b>Free</b><small>10 active clients</small></div><b>₦0</b></div><div class="offer"><div><b>Premium</b><small>Unlimited active clients</small></div><b>' +
          money(profile.price * 100) +
          ' / month</b></div>',
      ) +
      notice(
        'Live invoice commission is 1% on Free and 0% on Premium. We use your plan when checkout starts. Paystack fees are separate and the client pays the invoice total.',
      ) +
      notice(
        'SynthaxLab reviews each request manually. No payment will be taken and there is no automatic renewal.',
      ) +
      (!profile.verified
        ? btn('resend:email', 'Verify email first', 'primary')
        : s.requestAt
          ? notice('Awaiting review · ' + accessDate(s.requestAt)) +
            btn('billing:withdraw', 'Withdraw request')
          : btn(
              'billing:request',
              premium ? 'Request another month' : 'Request Premium',
              'primary',
            )),
  )
}
async function changeSubscription(action) {
  apply(await request('/subscription', { bid, p: { action, version: subscription.version } }))
  render()
  subscriptionPage()
  toast(action === 'request' ? 'Request sent to SynthaxLab' : 'Request withdrawn')
}
function unlockPrompt() {
  adminData = decision = null
  panel(
    'SynthaxLab admin',
    notice('Verify ' + profile.email + ' to manage businesses for 30 minutes on this device.') +
      btn('resend:admin', 'Send admin code', 'primary'),
  )
}
async function openAdmin() {
  adminData = await request('/admin')
  adminGroup = 'All'
  dashboard()
}
function matchingBusiness(w, group) {
  return (
    group === 'All' ||
    w.status === group ||
    w.plan === group ||
    (group === 'Requests' && w.requestAt > 0)
  )
}
function businessRows(query = '') {
  return card(
    adminData.businesses
      .filter(
        (w) =>
          matchingBusiness(w, adminGroup) &&
          (w.name + ' ' + w.owner).toLowerCase().includes(query.trim().toLowerCase()),
      )
      .map((w) =>
        row(
          'business:' + w.id,
          'Projects',
          w.name,
          w.owner + ' · ' + w.plan + ' · ' + w.active + ' active',
          w.requestAt ? pill('Request', 'gold') : pill(w.status),
          'blue',
          true,
        ),
      )
      .join(''),
    'No matching businesses',
  )
}
function dashboard() {
  const list = adminData.businesses
  const filters = ['All', 'Requests', 'Premium', 'Active', 'Suspended', 'Pending']
  panel(
    'SynthaxLab admin',
    label('Businesses', 'admin', 'Refresh') +
      '<div class="segments">' +
      filters
        .map((g) =>
          btn(
            'group:' + g,
            g + ' ' + list.filter((w) => matchingBusiness(w, g)).length,
            g === adminGroup ? 'selected' : '',
          ),
        )
        .join('') +
      '</div>' +
      '<input aria-label="Search businesses" id="bizSearch" type="search" placeholder="Find by business or owner email"><div id="bizRows">' +
      businessRows() +
      '</div>' +
      label('Recent activity') +
      card(
        adminData.history
          .map(
            (h) =>
              '<div class="logEntry"><b>' +
              esc(list.find((w) => w.id === h.bid)?.name || h.bid) +
              ' · ' +
              esc(actionNames[h.operation] || h.operation) +
              '</b><small>' +
              accessDate(h.at) +
              (h.reason ? ' · ' + esc(h.reason) : '') +
              '</small></div>',
          )
          .join(''),
        'No decisions yet',
      ),
  )
}
const actionNames = {
  suspend: 'Suspend',
  restore: 'Restore access',
  approve: 'Approve business',
  decline: 'Decline request',
  grant: 'Grant one month',
  downgrade: 'Move to Free',
  request: 'Premium requested',
  withdraw: 'Request withdrawn',
}
function businessDetails(id) {
  const w = adminData.businesses.find((w) => w.id === id)
  const action = (op, style) => btn('decide:' + op + ':' + id, actionNames[op], style)
  panel(
    w.name,
    label('Workspace', 'admin', 'All businesses') +
      info(
        ['Owner', w.owner],
        ['Business ID', w.id],
        ['Email', w.verified ? 'Verified' : 'Unverified'],
        ['Access', w.status],
        ['Reason', w.reason],
        ['Active clients', w.active],
        ['Plan', w.plan],
        ['Premium until', w.plan === 'Premium' ? accessDate(w.until) : ''],
        ['Requested', w.requestAt ? accessDate(w.requestAt) : ''],
      ) +
      label('Premium · ' + money(adminData.price * 100) + ' / month') +
      (w.status === 'Active' ? action('grant', 'primary') : '') +
      (w.requestAt ? action('decline') : '') +
      (w.plan === 'Premium' ? action('downgrade') : '') +
      label('Access') +
      action(w.status === 'Active' ? 'suspend' : w.status === 'Pending' ? 'approve' : 'restore'),
  )
}
function decisionForm(action, id) {
  const w = adminData.businesses.find((w) => w.id === id)
  decision = { action, version: w.version, id }
  const explanation = {
    suspend:
      'The owner and clients will lose access to this workspace. The owner can see your reason.',
    restore: 'The owner and clients can use this workspace again.',
    approve: 'The owner can start using this workspace.',
    decline: 'The owner will see your reason in Notifications.',
    grant:
      'Add one calendar month from today or the current expiry, whichever is later. This does not charge the owner.',
    downgrade: 'The 10-client limit takes effect immediately. Existing records stay intact.',
  }
  panel(
    actionNames[action] + '?',
    notice(w.name + ' · ' + explanation[action]) +
      fields(
        'decision',
        '',
        ['suspend', 'decline'].includes(action)
          ? field('reason', 'Reason · up to 240 characters', '', 'note')
          : '',
        actionNames[action],
      ) +
      btn('business:' + id, 'Cancel'),
  )
}
async function commitDecision(reason) {
  const { action, version, id } = decision
  const latest = await request('/admin-action', { bid: id, p: { action, version, reason } })
  if (id === bid) {
    setProfile(await request('/me'))
    await loadBusiness(bid, false)
  }
  adminData = latest
  decision = null
  dashboard()
  toast('Decision saved')
}
