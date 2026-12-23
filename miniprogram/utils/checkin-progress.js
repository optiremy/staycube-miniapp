const auth = require('./cloudbase-auth')
const drafts = require('./self-checkin-drafts')
// Only a navigation hint. Application and guide endpoints still verify ownership.
const key = 'staycube.checkin-progress.v1'
function read() {
  try {
    const saved = wx.getStorageSync(key)
    return saved && saved.owner === auth.read()?.sub ? saved : null
  } catch { return null }
}
function update({ applicationId, status, version, expiresAt, started, recordId, guideAvailable, explicitlyStarted, reviewed }) {
  const last = read()
  const same = last && last.applicationId === applicationId
  try {
    if (status === 'none') {
      wx.removeStorageSync(key)
      return
    }
    if (status === 'expired' || status === 'revoked') {
      if (last && (!applicationId || same) && last.status !== 'done') {
        wx.setStorageSync(key, { owner: auth.read()?.sub, applicationId: last.applicationId, status })
      }
      return
    }
    if (same && ['expired', 'revoked'].includes(last.status) && status === 'submitted') return
    if (!applicationId || !['draft', 'submitted', 'police_retry', 'passport_retry', 'no_booking', 'ready', 'done'].includes(status)) return
    if (same && last.status === 'done' && status === 'ready' && (!version || last.version === version)) return
    const until = Date.parse(expiresAt) || (same && last.until) || 0
    // The status endpoint returns draft both before and after local edits.
    const hasDraft = status === 'draft' && Boolean(
      started || explicitlyStarted || (same && last.started) || drafts.getDraft(recordId)?.applicationId === applicationId
    )
    wx.setStorageSync(key, { owner: auth.read()?.sub, applicationId, status, started: hasDraft, version: version || (same && last.version) || '', reviewed: !!reviewed, guideAvailable: guideAvailable !== false, until })
  } catch {}
}
function current() {
  const state = read()
  if (!state || !state.applicationId || ['done', 'expired', 'revoked'].includes(state.status) || (state.until && state.until <= Date.now())) return null
  return state
}
function completed() {
  const state = read()
  return !!state && state.status === 'done' && state.guideAvailable !== false && (!state.until || state.until > Date.now())
}
function versionFor(applicationId) {
  const saved = read()
  return saved && saved.applicationId === applicationId ? saved.version : ''
}
module.exports = { update, current, completed, versionFor }
