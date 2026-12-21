const assert = require('node:assert/strict')
const selfCheckinDrafts = require('../utils/self-checkin-drafts')

function loadHomePage() {
  let definition
  global.Page = (value) => { definition = value }
  const modulePath = require.resolve('../pages/home/index')
  delete require.cache[modulePath]
  require(modulePath)
  return { ...definition, data: { ...definition.data } }
}

function loadApp() {
  let definition
  global.App = (value) => { definition = value }
  const modulePath = require.resolve('../app')
  delete require.cache[modulePath]
  require(modulePath)
  return definition
}

function loadSelfCheckinPage() {
  let definition
  global.Page = (value) => { definition = value }
  const modulePath = require.resolve('../pages/index/index')
  delete require.cache[modulePath]
  require(modulePath)
  return { ...definition, data: { ...definition.data } }
}

function attachSetData(page) {
  page.setData = function setData(changes, callback) {
    this.data = { ...this.data, ...changes }
    if (callback) callback()
  }
}

async function run() {
  const originalListDrafts = selfCheckinDrafts.listDrafts
  const originalGetCurrentPages = global.getCurrentPages
  const originalGetApp = global.getApp
  const originalApp = global.App
  const originalPage = global.Page
  const originalGetDraft = selfCheckinDrafts.getDraft
  const originalWx = global.wx
  selfCheckinDrafts.listDrafts = () => [{
    recordId: 'old-draft',
    locale: 'zh-CN',
    applicationId: 'another-user',
    guestName: '旧草稿',
    checkinDate: '2026-10-23',
    step: 4,
    updatedAt: Date.now(),
  }, {
    recordId: 'draft-1',
    locale: 'zh-CN',
    applicationId: 'owned', publicEntry: true,
    guestName: '张女士',
    checkinDate: '2026-10-23',
    step: 4,
    updatedAt: Date.now(),
  }]
  selfCheckinDrafts.getDraft = (recordId) => recordId === 'draft-1'
    ? { locale: 'zh-CN', applicationId: 'owned', publicEntry: true }
    : null
  global.getApp = () => ({ globalData: { foregroundRevision: 1 } })
  let navigationUrl = ''
  global.wx = { getStorageSync: key => key === 'cloudbase-guest-credentials' ? { accessToken: 'wx-session', expiresAt: Date.now() + 60000 } : null, navigateTo: ({ url }) => { navigationUrl = url }, setNavigationBarColor() {} }

  try {
    const session = require('../utils/checkin-session')
    require('../utils/stay-ticket').refresh = async () => null
    session.application = async () => ({ applicationId: 'owned', recordId: 'draft-1', status: 'draft' })
    const homePage = loadHomePage()
    attachSetData(homePage)
    homePage.onShow()
    assert.equal(homePage.data.draftModalVisible, false, 'no personal data before verification')
    await homePage.refreshTicket()
    assert.equal(homePage.data.draftModalVisible, true, 'home page display shows an existing draft')
    assert.equal(homePage.data.drafts.length, 1, 'only show drafts matching the verified application')
    assert.equal(homePage.data.activeDraft.recordId, 'draft-1', 'home page offers the resumable draft')

    homePage.resumeDraft({ currentTarget: { dataset: { id: 'draft-1' } } })
    assert.match(navigationUrl, /draft=draft-1/, 'resume navigation identifies the draft')
    assert.doesNotMatch(navigationUrl, /owned/, 'resume navigation keeps the application id out of the URL')

    const registrationPage = loadSelfCheckinPage()
    attachSetData(registrationPage)
    let loaded = false
    registrationPage.loadContext = async () => { loaded = true }
    session.application = async () => ({ applicationId: 'other', recordId: 'draft-1', status: 'draft' })
    registrationPage.onLoad({ draft: 'draft-1', locale: 'zh-CN' })
    await new Promise(resolve => setImmediate(resolve))
    assert.equal(loaded, false)
    assert.equal(registrationPage.data.screen, 'entryError')
    session.application = async () => ({ applicationId: 'owned', recordId: 'draft-1', status: 'draft' })
    await registrationPage.beginEntry()
    assert.equal(loaded, true)
    assert.equal(registrationPage.data.applicationId, 'owned')

    const remove = selfCheckinDrafts.removeDraft
    const originalSession = session.application
    try {
      let removed, exited = false
      selfCheckinDrafts.removeDraft = id => { removed = id }
      Object.assign(wx, { showModal: opts => opts.success?.({ confirm: true }), showLoading() {}, hideLoading() {} })
      homePage.refreshDraftModal(false)
      session.application = async () => { throw Error('offline') }
      await homePage.abandonApplication({ currentTarget: { dataset: { id: 'draft-1' } } })
      assert.equal(removed, undefined)
      assert.equal(homePage.data.draftModalVisible, true)
      registrationPage.setData({ screen: 'form' })
      registrationPage.returnHome = () => { exited = true }
      session.application = async (action, args) => {
        assert.equal(action, 'abandon')
        assert.equal(args.applicationId, 'owned')
        return { abandoned: true }
      }
      await registrationPage.abandonApplication()
      assert.equal(removed, 'draft-1')
      assert.equal(exited, true)
      assert.equal(registrationPage._abandoned, true)
      await homePage.abandonApplication({ currentTarget: { dataset: { id: 'draft-1' } } })
      assert.equal(homePage.data.draftModalVisible, false)
    } finally {
      selfCheckinDrafts.removeDraft = remove
      session.application = originalSession
    }
    homePage.closeDraftModal()
    assert.equal(homePage.data.draftModalVisible, false, 'dismissal closes the current prompt')
    homePage.onShow()
    assert.equal(homePage.data.draftModalVisible, false, 'returning from another page keeps the dismissed prompt closed')

    let refreshes = 0
    homePage.route = 'pages/home/index'
    homePage.refreshDraftModal = () => { refreshes += 1 }
    global.getCurrentPages = () => [homePage]
    const app = loadApp()
    app.onShow()
    assert.equal(refreshes, 1, 'returning to foreground refreshes the visible home page again')
  } finally {
    selfCheckinDrafts.listDrafts = originalListDrafts
    selfCheckinDrafts.getDraft = originalGetDraft
    global.getCurrentPages = originalGetCurrentPages
    global.getApp = originalGetApp
    global.App = originalApp
    global.Page = originalPage
    global.wx = originalWx
  }

  console.log('home draft resume assertions passed')
}

run().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
