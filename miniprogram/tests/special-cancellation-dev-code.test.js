const assert = require('node:assert/strict')

async function run() {
  const requests = []
  let envVersion = 'release'
  global.wx = {
    getAccountInfoSync: () => ({ miniProgram: { envVersion } }),
    request(options) { requests.push(options.url); options.success({ statusCode: 200, data: [] }) },
  }
  const { specialCancellationApi } = require('../utils/special-cancellation-api')

  // 正式版 / 体验版：开发码按普通申请码请求服务端，不返回示例数据
  assert.equal(await specialCancellationApi.getByAccessCode('123456'), null)
  assert.equal(requests.length, 1)

  // 开发版：返回本地示例数据，后续保存、上传、提交都不请求服务端
  envVersion = 'develop'
  const item = await specialCancellationApi.getByAccessCode('123456')
  assert.equal(item.status, 'awaiting_guest')
  await specialCancellationApi.saveGuest(item.id, '123456', { booking_number: 'A1', guest_phone: '13800138000' })
  const attachment = await specialCancellationApi.uploadAttachment(item.id, '123456', { proof_purposes: ['supporting'], description: '', is_sensitive: false }, { path: '/tmp/a.jpg', name: 'a.jpg', mimeType: 'image/jpeg', size: 10, originalBytes: 10 })
  assert.equal(attachment.original_name, 'a.jpg')
  const submitted = await specialCancellationApi.submit(item.id, '123456', { booking_number: 'A1', guest_phone: '13800138000' })
  assert.equal(submitted.status, 'pending_review')
  assert.equal(requests.length, 1, 'development codes must not reach the server')
  const supplementCalls = []
  envVersion = 'release'
  const application = { id: 'application-sample', submitted_at: '2026-11-21T09:00:00Z', guest_can_supplement: true, guest_material_count: 5, guest_material_limit: 5, attachments: [], review_events: [] }
  global.wx.request = options => {
    const event = options.data && options.data.body ? JSON.parse(options.data.body) : null
    if (options.url.endsWith('/submit_special_cancellation_supplement') || event?.path === '/rpc/submit_special_cancellation_supplement') {
      supplementCalls.push(event ? event.body : options.data)
      const result = event ? { statusCode: 200, body: JSON.stringify(application) } : application
      options.success({ statusCode: 200, data: result })
    } else options.success({ statusCode: 200, data: [application] })
  }
  let methods
  global.Page = page => { methods = page }
  require('../pages/special-cancellation/index')
  const page = {...methods, data: {...methods.data}, setData(values) { Object.assign(this.data, values) }}
  page.onLoad()
  page._accessCode = '654321'
  for (const status of ['pending_review', 'pending_call', 'need_more_info']) {
    application.status = status
    page.loadItem(application)
    assert.equal(page.data.progress.canSupplement, true, status)
    assert.equal(page.data.progress.atLimit, true)
    page.updateSupplementNote({ detail: { value: '  可以联系我核对。  ' } })
    await page.submitSupplement()
    assert.equal(supplementCalls.at(-1).p_note, '可以联系我核对。')
    assert.match(supplementCalls.at(-1).p_submission_id, /^[0-9a-f-]{36}$/)
  }
  application.status = 'approved'
  page.loadItem(application)
  assert.equal(page.data.progress.canSupplement, false)
  assert.equal(supplementCalls.length, 3)
  console.log('special cancellation dev code assertions passed')
}

run().catch(error => { console.error(error); process.exit(1) })
