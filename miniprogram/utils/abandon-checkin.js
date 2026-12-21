const session = require('./checkin-session')
const progress = require('./checkin-progress')
const drafts = require('./self-checkin-drafts')

module.exports = async function abandon(page, applicationId, recordId, finish) {
  if (!applicationId || !recordId || page._abandoning || page._submitActive ||
      page.data.submitting || page.data.submissionUncertain || page.data.paymentBusy) return
  page._abandoning = true
  const { abandon, abandonPrompt, abandonError } = page.data.entry
  try {
    const confirmed = await new Promise(resolve => wx.showModal({
      title: abandon, content: abandonPrompt, confirmColor: '#b42318',
      success: res => resolve(res.confirm), fail: () => resolve(false),
    }))
    if (!confirmed) return
    wx.showLoading({ title: abandon, mask: true })
    let result
    try {
      result = await session.application('abandon', { applicationId })
    } finally { wx.hideLoading() }
    if (result?.abandoned !== true) throw Error('UNCONFIRMED')
    if (progress.current()?.applicationId === applicationId) progress.update({ status: 'none' })
    drafts.removeDraft(recordId)
    finish()
  } catch {
    wx.showModal({ title: abandon, content: abandonError, showCancel: false })
  } finally { page._abandoning = false }
}
