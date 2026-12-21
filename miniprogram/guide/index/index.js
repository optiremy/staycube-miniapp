const progress = require('../../utils/checkin-progress')
const appLocale = require('../../utils/app-locale')
const session = require('../../utils/checkin-session')
const guideActions = require('./copy')
const entryCopy = require('../../data/checkin-entry-copy')
// Match the guest welcome image's spelling and capitalization.
const roomNames = { 汉城: 'HanCheng', 秦都: 'QinDu', 莲湖: 'LianHu', 长安: 'ChangAn', 雁塔: 'YanTa', 碑林: 'BeiLin', 未央: 'WeiYang', 曲江: 'QuJiang', 灞上: 'BaShang', 临潼: 'LinTong' }
function roomDisplay(guide) {
  const name = guide.room_name
  const bed = guide.bed_label ? ' ' + guide.bed_label : ''
  const roomName = (guide.locale || appLocale.getLocale()) === 'zh-CN' ? name : (roomNames[name] || name)
  return { roomName, roomLabel: roomName + bed }
}
const steps = [
  ['如何到达旅宿', '我已到达旅宿大门', 'arrival'],
  ['进入旅宿', '我已成功进入旅宿', 'door'],
  ['更换拖鞋', '我已换好拖鞋'],
  ['获取房卡', '我已领取房卡', 'card'],
  ['进入房间', '我已进入房间', 'direction'],
  ['找到房床', '我已找到房间及床位'],
]

function markerStyle(marker) {
  if (!marker) return ''
  const { x, y, width, height } = marker
  if (![x, y, width, height].every(Number.isFinite) || x < 0 || y < 0 || width <= 0 || height <= 0 || x + width > 100 || y + height > 100) return ''
  return 'left:' + x + '%;top:' + y + '%;width:' + width + '%;height:' + height + '%'
}

Page({
  data: { steps, index: 0, status: 'loading', guide: null, navigation: guideActions('zh-CN'), entry: entryCopy('zh-CN') },
  onLoad(options) {
    this.applicationId = options.applicationId || ''
    this.setData({ entry: entryCopy(appLocale.getLocale()) })
    this.fromMessage = Boolean(this.applicationId && options.event === 'ready')
    this.revision = 0
    this.offline = state => {
      if (!state.isConnected) this.clearGuide('offline')
    }
    wx.onNetworkStatusChange(this.offline)
  },
  onShow() { this.loadGuide() },
  onHide() { this.clearGuide('loading') },
  onUnload() {
    this.clearGuide('loading')
    wx.offNetworkStatusChange(this.offline)
  },
  clearGuide(status) {
    this.revision++
    clearTimeout(this.expiry)
    this.setData({ status, confirming: false, confirmError: '', guide: null, roomName: '', roomLabel: '', marker: '', photo: '' })
  },
  async loadGuide() {
    this.clearGuide('loading')
    const revision = this.revision
    try {
      const result = await session.request('/functions/v1/public-checkin/read', {
        applicationId: this.applicationId,
        ...(this.fromMessage ? { event: 'ready' } : {}),
      })
      if (revision !== this.revision) return
      if (result.status !== 'ready') {
        if (['expired', 'revoked'].includes(result.status)) progress.update({ applicationId: this.applicationId, status: result.status })
        this.clearGuide(['pending', 'expired', 'revoked'].includes(result.status) ? result.status : 'error')
        return
      }
      const until = Math.min(Date.parse(result.expiresAt), Date.parse(result.urlsExpireAt))
      if (!(until > Date.now()) || !result.guide || !result.applicationId ||
          (this.applicationId && this.applicationId !== result.applicationId)) throw new Error('GUIDE_INVALID')
      progress.update(result)
      this.fromMessage = false
      this.applicationId = result.applicationId
      this.until = until
      this.expiry = setTimeout(() => this.clearGuide('renew'), until - Date.now())
      const index = this.version === result.version ? this.data.index :
        result.guide.completed ? steps.length : result.guide.card_collected ? 4 : 0
      this.version = result.version
      const g = result.guide
      const navigation = guideActions(g.locale)
      const names = g.copy && [g.copy.arrival,g.copy.enter,g.copy.slippers,g.copy.card,g.copy.route,
        g.is_private_room ? g.copy.privateRoom : g.copy.bed]
      const labels = steps.map(([label,,asset], index) => [names?.[index] || label,
        index === 5 && g.is_private_room ? navigation.foundRoom : navigation.stepActions[index], asset])
      if (!names && g.is_private_room) labels[5][0] = '找到房间'
      this.setData({ steps: labels, navigation, guide: g, ...roomDisplay(g), status: 'ready' })
      this.showStep(index)
    } catch {
      if (revision === this.revision) this.clearGuide('error')
    }
  },
  showStep(index) {
    if (!this.data.guide || Date.now() >= this.until) return this.clearGuide('renew')
    if (index === steps.length) progress.update({ applicationId: this.applicationId, status: 'done', version: this.version })
    const g = this.data.guide
    const asset = steps[index] && steps[index][2]
    const photo = asset ? '/guide/assets/' + asset + '.jpg' : index === 2 ? g.slipper_photo_url : index === 5 ? g.bed_photo_url : ''
    const marker = markerStyle(index === 2 ? g.slipper_marker : index === 5 ? g.bed_marker : null)
    this.guideScrolled = false
    this.setData({ index, showPhotoHint: false, confirmError: '', photo: photo || '', marker, imageFailed: false })
    wx.pageScrollTo({ scrollTop: 0, duration: 0 })
  },
  checkGuidePhoto() {
    const index = this.data.index
    const query = this.createSelectorQuery()
    query.select('.reader').boundingClientRect()
    query.select('.photo').boundingClientRect()
    query.exec(([reader, photo]) => {
      if (reader && photo && index === this.data.index && !this.guideScrolled) {
        this.setData({ showPhotoHint: photo.bottom > reader.bottom + 2 })
      }
    })
  },
  onGuideScroll(event) {
    if (event.detail.scrollTop > 10 && !this.guideScrolled) {
      this.guideScrolled = true
      if (this.data.showPhotoHint) this.setData({ showPhotoHint: false })
    }
  },
  async next() {
    const { index, guide, confirming } = this.data
    if (confirming || !guide || index >= steps.length) return
    if (Date.now() >= this.until) return this.clearGuide('renew')
    const action = index === 3 && !guide.card_collected ? 'card' : index === 5 && !guide.completed ? 'complete' : ''
    if (action) {
      const revision = this.revision
      this.setData({ confirming: true, confirmError: '' })
      try {
        const result = await session.application(action, { applicationId: this.applicationId, version: this.version })
        if (revision !== this.revision) return
        if (!result || !result.ok) throw Error('NOT_CONFIRMED')
        this.setData({ confirming: false, guide: { ...guide, door_code: null, card_collected: true, completed: action === 'complete' } })
      } catch {
        if (revision === this.revision) this.setData({ confirming: false, confirmError: '暂未确认，请重试。若仍未成功，请联系工作人员。' })
        return
      }
    }
    this.showStep(index + 1)
  },
  previous() { if (!this.data.confirming && this.data.index > 0) this.showStep(this.data.index - 1) },
  routeAgain() { this.showStep(4) },
  restart() { this.showStep(0) },
  imageError() { this.setData({ imageFailed: true }) },
  previewWelcome() {
    const url = this.data.guide && this.data.guide.welcome_image_url
    if (!url || Date.now() >= this.until) return this.clearGuide('renew')
    wx.previewImage({ urls: [url], current: url })
  },
  preview() {
    if (this.data.photo.startsWith('/guide/assets/')) wx.previewImage({ urls: [this.data.photo] })
  },
  home() { wx.reLaunch({ url: '/pages/home/index' }) },
})
