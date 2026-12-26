const assert = require('node:assert/strict')
const session = require('../utils/checkin-session')
const auth = require('../utils/cloudbase-auth')
const transport = require('../utils/guest-transport')
let definition
global.Page = def => { definition = def }
const storage = new Map()
const progress = require('../utils/checkin-progress')
global.wx = { getStorageSync: k => storage.get(k), setStorageSync: (k,v) => storage.set(k,v), removeStorageSync: k => storage.delete(k), onNetworkStatusChange() {}, offNetworkStatusChange() {}, pageScrollTo() {} }
function page() {
  return { ...definition, data: { ...definition.data }, setData(patch, cb) { Object.assign(this.data, patch); if (cb) cb() } }
}

async function run() {
  let calls = 0
  auth.accessToken = async () => null
  auth.signIn = async () => { throw Error('LOGIN_FAILED') }
  transport.requestGuest = async () => { calls++ }
  await assert.rejects(session.application('start'), /LOGIN_FAILED/)
  assert.equal(calls, 0)
  auth.accessToken = async () => 'fixture'
  transport.requestGuest = async (path, data, timeout, token) => {
    assert.equal(token, 'fixture')
    assert.equal(data.accepted, false)
    calls++
  }
  wx.requestSubscribeMessage = ({ success }) => success({ fixture: 'reject' })
  assert.equal(await session.subscribe('id', 'ready', 'fixture'), false)
  assert.equal(calls, 1)
  require('../pages/index/index')
  const { selfCheckinApi } = require('../utils/self-checkin-api')
  const fresh = page()
  fresh._entryOptions = {}
  fresh._uploaded = {}
  const actions = []
  const payment = require('../utils/self-checkin-payment')
  const drafts = require('../utils/self-checkin-drafts')
  auth.read = () => ({ sub: 'owner' })
  selfCheckinApi.getPublicEntryContext = async () => ({ rules_locale: { items: [] }, rules_version: 'v' })
  session.application = async (action, fields) => {
    actions.push(action)
    if (action === 'status') return { status: 'none' }
    if (action === 'prepareDeposit') {
      assert.equal(fields.plannedDate, '2026-12-24')
      return { recordId: 'new-record', token: 'fixture', status: 'unpaid', expiresAt: new Date(Date.now()+60000).toISOString() }
    }
    assert.equal(action, 'depositResult')
    assert.equal(fields.token, 'fixture')
    return { applicationId: 'new', recordId: 'new-record', status: 'draft', previousProof: fields.path }
  }
  await fresh.beginEntry()
  fresh.selectPlannedDate({ detail: { value: '2026-12-24' } })
  await fresh.startApplication()
  assert.equal(fresh.data.screen, 'form')
  fresh.persistDraftSnapshot()
  assert.equal(drafts.getDraft('new-record'), null)
  await fresh.goNext()
  fresh.data.form.guest_name = '测试旅客'
  await fresh.goNext()
  assert.equal(fresh.data.step, 0)
  fresh.data.form.contact = '13800000000'
  await fresh.goNext()
  assert.deepEqual(actions, ['status', 'prepareDeposit'])
  assert.equal(fresh.data.step, 1)
  assert.equal(progress.current(), null)
  assert.equal(drafts.getDraft('new-record').unpaid, true)
  const resumed = page()
  resumed._entryOptions = {}
  await resumed.beginEntry()
  assert.equal(resumed.data.step, 1)
  assert.equal(resumed.data.form.contact, '13800000000')
  assert.equal(resumed.data.applicationId, '')
  resumed.data.step = 4
  payment.callPayment = async () => ({ status: 'pending' })
  await resumed.refreshPaymentStatus()
  assert.equal(resumed.data.applicationId, '')
  payment.callPayment = async () => ({ status: 'paid' })
  await resumed.refreshPaymentStatus()
  assert.equal(resumed.data.applicationId, 'new')
  assert.equal(drafts.getDraft('new-record').applicationId, 'new')
  assert.equal(resumed.data.canAbandon, false)
  await resumed.goNext()
  assert.equal(resumed.data.step, 3)
  storage.clear()
  fresh._uploadIds = { deposit: 1 }
  Object.assign(fresh.data, { step: 4, paymentChannel: 'other', depositProofPhoto: 'fixture.jpg' })
  selfCheckinApi.uploadGuestDepositProof = async () => { throw Error('offline') }
  await fresh.goNext()
  assert.equal(fresh.data.applicationId, '')
  assert.equal(fresh.data.step, 4)
  selfCheckinApi.uploadGuestDepositProof = async () => 'proof'
  await Promise.all([fresh.goNext(), fresh.goNext()])
  assert.equal(fresh.data.step, 3)
  assert.equal(fresh.data.applicationId, 'new')
  assert.equal(fresh.data.hasProof, true)
  assert.equal(actions.filter(a => a === 'depositResult').length, 2)
  storage.clear()
  const returned = page()
  returned._entryOptions = {}
  returned.data.locale = 'zh-CN'
  session.application = async () => ({ applicationId: 'id', recordId: 'record', status: 'draft', started: true, returnReason: '请核对预订姓名', previousProof: 'proof' })
  selfCheckinApi.getMyContext = async () => ({ state: 'active', context: { id: 'record', token: 'fixture', signature_record_id: 'old', status: 'need_more_info', guest_name: '示例旅客', rules_locale: [] } })
  await returned.beginEntry()
  assert.equal(returned.data.screen, 'form')
  assert.equal(returned.data.step, 0)
  assert.equal(returned.data.form.guest_name, '示例旅客')
  assert.equal(returned.data.returnReason, '请核对预订姓名')
  assert.equal(returned.data.signatureReady, false)
  assert.equal(returned._uploaded.depositProofPath, 'proof')
  assert.equal(progress.current().started, true)
  const entry = page()
  entry._entryOptions = { applicationId: 'id' }
  session.application = async () => ({ applicationId: 'id', recordId: 'record', status: 'police_retry' })
  await entry.beginEntry()
  assert.equal(entry.data.step, 3)
  assert.equal(entry.data.documentType, 'mainland_id')
  assert.equal(entry.data.policeRetry, true)
  entry.data.form = { police_code: '001234', police_completed_confirmed: true }
  session.request = async (path, data) => {
    assert.equal(path, '/rest/v1/rpc/checkin_replace_police_code')
    assert.deepEqual(data, { p_id:'id', p_code:'001234', p_confirmed:true })
  }
  await entry.replacePoliceCode()
  assert.equal(entry.data.screen, 'submitted')
  require('../guide/index/index')
  const g = page()
  g.onLoad({applicationId:'id',event:'ready'})
  const future = new Date(Date.now()+60000).toISOString()
  let reads=0
  session.request = async () => {
    reads++
    return {status:'ready',applicationId:'id',version:'v',expiresAt:future,urlsExpireAt:future,guide:{welcome_image_url:'https://private.invalid/fixture.png',room_name:'汉城',bed_label:'B',locker_label:'B',slipper_number:'08'}}
  }
  await g.loadGuide()
  assert.equal(g.data.roomLabel, '汉城 B')
  const events=[]
  session.application = async (action, payload) => {
    events.push(action)
    assert.deepEqual(payload,{applicationId:'id',version:'v'})
    return {ok:events.length!==1}
  }
  for(let i=0;i<3;i++) await g.next()
  await g.next()
  assert.equal(g.data.index,3)
  await Promise.all([g.next(),g.next()])
  assert.equal(g.data.guide.door_code,null)
  await g.next()
  assert.equal(progress.current().status, 'ready')
  await g.next()
  assert.deepEqual(events,['card','card','complete'])
  assert.equal(progress.current(), null)
  assert.equal(g.data.index,6)
  assert.equal(g.data.guide.welcome_image_url,'https://private.invalid/fixture.png')
  g.imageError()
  assert.equal(g.data.imageFailed,true)
  await g.loadGuide()
  assert.equal(g.data.index,6)
  assert.equal(g.data.imageFailed,false)
  g.previous()
  assert.equal(g.data.index,5)
  g.routeAgain()
  assert.equal(g.data.index,4)
  g.restart()
  assert.equal(g.data.index,0)
  assert.equal(reads,2)
  g.offline({isConnected:false})
  assert.equal(g.data.roomLabel,'')
  assert.equal(g.data.guide,null)
  const locales = require('../utils/app-locale')
  for (const locale of locales.SUPPORTED) {
    wx.getStorageSync = key => key === locales.STORAGE_KEY ? locale : ''
    await g.loadGuide()
    assert.equal(g.data.roomLabel, locale === 'zh-CN' ? '汉城 B' : 'HanCheng B')
    g.onHide()
    assert.equal(g.data.roomName, '')
  }
  const pending = g.loadGuide()
  g.onHide()
  await pending
  assert.equal(g.data.guide,null)
  g.onUnload()
  wx.getStorageSync = key => storage.get(key)
  progress.update({ applicationId: 'id', status: 'done', guideAvailable: false })
  assert.equal(progress.completed(), false)
  progress.update({ applicationId: 'id', status: 'ready', version: 'new' })
  assert.equal(progress.current().status, 'ready')
  const reader = page()
  reader.onLoad({applicationId:'id'})
  session.request = async () => ({status:'ready',applicationId:'id',version:'new',expiresAt:future,urlsExpireAt:future,
    guide:{delivery_v1:true,locale:'zh-CN',card_collected:false,completed:false}})
  const writes=[]
  session.application=async (action,data)=>{writes.push([action,data.page]);return {ok:true}}
  await reader.loadGuide()
  assert.equal(reader.data.navigation.next,'下一步')
  for(let round=0;round<2;round++){
    reader.restart()
    for(let step=1;step<=6;step++){
      await reader.next()
      assert.equal(reader.data.index,step)
    }
    assert.equal(progress.current().status,'ready')
    assert.equal(reader.data.guide.card_collected,false)
    assert.equal(reader.data.guide.completed,false)
  }
  assert.deepEqual(writes,[ 'arrived', ...Array(2).fill(['arrived','entered','slippers','card','room','complete','notes']).flat() ].map(key=>['view',key]))
  reader.onUnload()
  console.log('公共申请登录、拒绝订阅、公安码补办、六步指引和离线清理通过')
}
run().catch(error=>{console.error(error);process.exitCode=1})
