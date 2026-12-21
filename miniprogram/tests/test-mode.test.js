const assert = require('node:assert/strict')
const config = require('../config')
const testMode = require('../utils/test-mode')
const { preArrivalApi } = require('../utils/pre-arrival-api')
const { luggageStorageApi } = require('../utils/luggage-storage-api')
const { selfCheckinApi } = require('../utils/self-checkin-api')

async function run() {
  assert.equal(testMode.enabled, false, 'guest flows must use production APIs')
  const requests = []
  const uploads = []
  const originalWx = global.wx
  const originalKey = config.cloudbasePublishableKey
  config.cloudbasePublishableKey = 'test-publishable'
  global.wx = {
    getStorageSync: () => ({ accessToken: 'wx-session', expiresAt: Date.now() + 60000 }),
    request(options) {
      requests.push(options)
      if (options.url.endsWith('/rpc/create_luggage_storage_public_draft_v2')) {
        options.success({ statusCode: 200, data: [{ id: 'draft-id', token: 'draft-token' }] })
        return
      }
      assert.ok(options.url.endsWith('/functions/background-save'))
      const ids = {
        '/rpc/submit_luggage_storage_record': 'luggage-id',
        '/rpc/submit_pre_arrival_v2': 'arrival-id',
        '/rpc/submit_self_checkin_record': 'checkin-id',
      }
      const id = ids[JSON.parse(options.data.body).path]
      assert.ok(id)
      options.success({ statusCode: 200, data: {
        statusCode: 200, body: JSON.stringify([{ id, status: 'submitted' }]),
      } })
    },
    uploadFile(options) {
      uploads.push(options)
      options.success({ statusCode: 200, data: JSON.stringify({ Key: 'uploaded/object.jpg' }) })
    },
  }

  try {
    const arrival = await preArrivalApi.submit({
      locale: 'zh-CN', guestName: '测试', contactMethod: 'phone', contactValue: '13800138000',
      arrivalTime: '18:00', bedPreference: 'all', guestNote: '',
    })
    assert.equal(arrival.status, 'submitted')

    const draft = await luggageStorageApi.createDraft()
    assert.equal(draft.id, 'draft-id')
    assert.match(await luggageStorageApi.uploadPhoto(draft.id, '/tmp/photo.jpg'), /^luggage-storage\/draft-id\/photo-/)
    assert.equal((await luggageStorageApi.submit(draft.token, {})).status, 'submitted')

    assert.match(await selfCheckinApi.uploadGuestSignature('checkin-id', '/tmp/signature.png'), /^self-checkin\/checkin-id\/signature-/)
    assert.match(await selfCheckinApi.uploadGuestForeignDocument('checkin-id', 'passport', '/tmp/passport.jpg'), /^self-checkin-documents\/checkin-id\/passport-/)
    assert.match(await selfCheckinApi.uploadGuestDepositProof('checkin-id', '/tmp/deposit.jpg'), /^self-checkin-documents\/checkin-id\/deposit-/)
    const submitted = await selfCheckinApi.submitGuest('checkin-token', {})
    assert.equal((Array.isArray(submitted) ? submitted[0] : submitted).status, 'submitted')
    assert.equal(requests.length, 4)
    assert.equal(uploads.length, 4)
    assert.equal(requests[3].data.headers.authorization, 'Bearer wx-session')
    assert.equal(requests[3].header.Authorization, 'Bearer wx-session')
    assert.ok(uploads.slice(1).every(item => item.header.Authorization === 'Bearer wx-session'))
    assert.equal(uploads[0].header.Authorization, 'Bearer test-publishable')
    assert.ok(requests.slice(0, 3).every(item => item.header.Authorization === 'Bearer test-publishable'))
    const gateway = 'https://staycube-prod-d0g2d759v95954cd6.api.tcloudbasegateway.com/'
    assert.ok(requests.every(({ url }) => url.startsWith(gateway)))
    assert.ok(uploads.every(({ url }) => url.startsWith(gateway)))
  } finally {
    global.wx = originalWx
    config.cloudbasePublishableKey = originalKey
  }
  console.log('production guest API integration assertions passed')
}

run().catch((error) => { console.error(error); process.exitCode = 1 })
