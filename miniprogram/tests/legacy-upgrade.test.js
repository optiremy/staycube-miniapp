const assert = require('node:assert/strict')
const session = require('../utils/checkin-session')
const auth = require('../utils/cloudbase-auth')
const drafts = require('../utils/self-checkin-drafts')
const api = require('../utils/self-checkin-api').selfCheckinApi
const payment = require('../utils/self-checkin-payment')
let definition
const store = new Map()
global.wx = { getStorageSync:k=>store.get(k),setStorageSync:(k,v)=>store.set(k,v),pageScrollTo(){},setNavigationBarColor(){} }
global.Page = value => { definition = value }
require('../pages/index/index')
function page(options) {
  const p = {...definition,data:{...definition.data},_entryOptions:options,_draftTargetId:options.draft,
    setData(patch,cb){Object.assign(this.data,patch);cb?.()}}
  p.setData(p.localeData('zh-CN'))
  return p
}
async function run() {
  session.application = async () => {throw Object.assign(Error('closed'),{data:{code:'ENTRY_CLOSED'}})}
  const closed = page({})
  await closed.beginEntry()
  assert.equal(closed.data.screen,'entryError')
  assert.equal(closed.data.closed,true)
  drafts.saveDraft('old',{accessCode:'001234',locale:'zh-CN',rulesVersion:'1',step:4,
    state:{form:{guest_name:'测试',police_code:'123456',police_completed_confirmed:true,contact_method:'phone',contact:'13900001234',country_code:'+86'},confirmedRuleIds:['r1'],documentType:'mainland_id',docTypeConfirmed:true,rulesFinalConfirmed:true,paymentChannel:'wechat'},
    uploaded:{signaturePath:'saved'}})
  const old = page({draft:'old'})
  await old.beginEntry()
  assert.equal(old.data.screen,'invitation')
  assert.equal(old.data.form.guest_name || '', '')
  auth.read = () => ({sub:'one'})
  api.getPublicContextByAccessCode = async code => ({state:'active',context:{id:code==='001234'?'old':'other',token:'fixture',rules_version:'1',rules_locale:{items:[{id:'r1'}]}}})
  payment.callPayment = async route => {assert.equal(route,'status');return {status:'paid'}}
  await old.verifyInvitation('991234')
  assert.equal(old.data.screen,'invitation')
  await old.verifyInvitation('001234')
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(old.data.screen,'form')
  assert.equal(old.data.form.guest_name,'测试')
  assert.equal(old.data.paymentStatus,'paid')
  old.data.paymentStatus = 'pending'
  old.onShow()
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(old.data.paymentStatus,'paid')
  await old.payDeposit()
  const progress = require('../utils/checkin-progress')
  progress.update({applicationId:'owned',status:'ready'})
  assert.ok(progress.current())
  let redirected = false
  wx.reLaunch = () => {redirected = true}
  auth.read = () => ({sub:'two'})
  assert.equal(progress.current(),null)
  old.onShow()
  assert.equal(redirected,true)
  assert.equal(old.data.context,null)
  const other = page({code:'001234'})
  await other.beginEntry()
  assert.equal(other.data.screen,'invitation')
  assert.equal(other.data.form.guest_name || '', '')
}
run().catch(e=>{console.error(e);process.exitCode=1})
