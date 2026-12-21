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
  console.log('公共申请登录、拒绝订阅、公安码补办、六步指引和离线清理通过')
}
run().catch(error=>{console.error(error);process.exitCode=1})
