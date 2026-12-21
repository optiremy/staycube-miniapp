const auth = require('./cloudbase-auth')
const transport = require('./guest-transport')

let signingIn
async function credential() {
  if (!signingIn) {
    signingIn = (async () => {
      const token = await auth.accessToken() || (await auth.signIn()).accessToken
      if (!token) throw new Error('LOGIN_REQUIRED')
      return token
    })().finally(() => { signingIn = null })
  }
  return signingIn
}

async function authenticated(send) {
  const token = await credential()
  try {
    return await send(token)
  } catch (error) {
    if (error.statusCode === 401 && auth.read()?.accessToken === token) auth.clear()
    throw error
  }
}

function request(path, data, timeout) {
  return authenticated(token => transport.requestGuest(path, data, timeout, token))
}

function upload(bucket, path, filePath, type) {
  return authenticated(token => transport.uploadGuestFile(bucket, path, filePath, type, 45000, token))
}

function application(action, fields = {}) {
  return request('/functions/v1/public-checkin', { action, ...fields })
}

function subscribe(applicationId, event, templateId) {
  if (!applicationId || !templateId) return Promise.resolve(false)
  return authorization([templateId]).then(async result => {
    const accepted = result[templateId] === 'accept'
    await application('subscribe', { applicationId, event, templateId, accepted })
    return accepted
  })
}

function authorization(templateIds) {
  if (!templateIds.length) return Promise.resolve({})
  return new Promise((resolve, reject) => wx.requestSubscribeMessage({
    tmplIds: templateIds,
    success: resolve,
    fail: reject,
  }))
}

module.exports = { credential, request, upload, application, subscribe, authorization }
