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
    this.previousStay = options.previousStay === '1'
    this.applicationId = options.applicationId || ''
    this.setData({ entry: entryCopy(appLocale.getLocale()) })
    this.fromMessage = Boolean(this.applicationId && options.event === 'ready')
    this.revision = 0
    this.offline = state => {
      if (!state.isConnected) this.clearGuide('offline')
      else if (this.data.status === 'offline') this.loadGuide()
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
    clearTimeout(this.renewal)
    clearTimeout(this.retryCardTimer)
    if(['revoked','expired','staying'].includes(status))this.pendingCard=null
    const arrival=this.data.guide?.copy?.arrivalNote
    if(this.data.guide)this.publicNote=arrival ? '体育场站 D · '+arrival : '体育场站 D 出口，沿图示路线前往 A 座，乘电梯至 17 层。'
    this.setData({ offlineNote:this.publicNote||'',staySummary:null, offlineRoute:status==='offline' && !!this.applicationId, status, confirming: false, confirmError: '', guide: null, roomName: '', roomLabel: '', marker: '', photo: '' })
  },
  async loadGuide(background = false) {
    const silent = background === true && !!this.data.guide
    if (!silent) this.clearGuide('loading')
    else clearTimeout(this.renewal)
    const revision = this.revision
    try {
      const result = await session.request('/functions/v1/public-checkin/read', {
        applicationId: this.applicationId,
        ...(this.fromMessage ? { event: 'ready' } : {}),
      })
      if (revision !== this.revision) return
      if(['expired','pending','revoked'].includes(result.status) && this.applicationId){
        const summary=await session.application('staySummary',{applicationId:this.applicationId}).catch(()=>null)
        if(revision!==this.revision)return
        if(summary?.status==='staying'){
          this.clearGuide('staying')
          this.setData({staySummary:summary})
          this.expiry=setTimeout(()=>this.loadGuide(),60000)
          return
        }
      }
      if (result.status !== 'ready') {
        if (!this.previousStay && ['expired', 'revoked'].includes(result.status)) progress.update({ applicationId: this.applicationId, status: result.status })
        this.clearGuide(['pending', 'expired', 'revoked'].includes(result.status) ? result.status : 'error')
        return
      }
      const until = Math.min(Date.parse(result.expiresAt), Date.parse(result.urlsExpireAt))
      if (!(until > Date.now()) || !result.guide || !result.applicationId ||
          (this.applicationId && this.applicationId !== result.applicationId)) throw new Error('GUIDE_INVALID')
      const previousVersion = progress.versionFor(result.applicationId)
      if (!this.previousStay) progress.update(result)
      this.fromMessage = false
      this.applicationId = result.applicationId
      clearTimeout(this.expiry)
      clearTimeout(this.renewal)
      this.until = until
      if (until - Date.now() > 35000 && Date.parse(result.expiresAt) > until) {
        this.renewal = setTimeout(() => this.loadGuide(true), until - Date.now() - 5000)
      }
      this.expiry = setTimeout(() => this.clearGuide('renew'), until - Date.now())
      const same = this.version === result.version
      this.retryCount=0
      const index = same ? this.data.index : (result.firstOpen || this.version || (previousVersion && previousVersion !== result.version) || (result.guide.delivery_v1 && !previousVersion)) ? 0 :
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
      if (this.pendingCard && (this.pendingCard.version!==result.version || g.card_collected)) this.pendingCard=null
      if (this.pendingCard) this.scheduleCardRetry()
      if (silent && same) {
        if(index===2 || index===5) this.setData({photo:index===2?g.slipper_photo_url:g.bed_photo_url})
      } else this.showStep(index)
    } catch {
      if (revision !== this.revision) return
      if (!silent) return this.clearGuide('error')
      const delay=[500,1000,1800][this.retryCount||0]
      if(delay && Date.now()+delay<this.until) {
        this.retryCount=(this.retryCount||0)+1
        this.renewal=setTimeout(()=>this.loadGuide(true),delay)
      }

    }
  },
  showStep(index) {
    if (!this.data.guide || Date.now() >= this.until) return this.clearGuide('renew')
    if (!this.previousStay && index === steps.length) progress.update({ applicationId: this.applicationId, status: 'done', version: this.version })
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
  scheduleCardRetry() {
    clearTimeout(this.retryCardTimer)
    const pending=this.pendingCard
    if (!pending || this.version!==pending.version) return
    if(pending.attempts>=2){this.setData({confirmError:'领卡进度未同步，请返回领卡步骤重试。'});return}
    this.retryCardTimer=setTimeout(async()=>{
      if(this.pendingCard!==pending || !this.data.guide || this.version!==pending.version || Date.now()>=this.until)return
      pending.attempts++
      try {
        const result=await session.application('card',{applicationId:this.applicationId,version:pending.version})
        if(!result?.ok)throw Error('NOT_CONFIRMED')
        if(this.pendingCard===pending && this.version===pending.version && this.data.guide){
          this.pendingCard=null
          this.setData({guide:{...this.data.guide,card_collected:true},confirmError:''})
        }
      } catch { if(this.pendingCard===pending && this.data.guide)this.scheduleCardRetry() }
    },pending.attempts ? 6000 : 2000)
  },
  previewStep(event) {
    const step=Number(event.currentTarget.dataset.step)
    if (!this.data.guide || !this.data.guide.delivery_v1 || this.data.confirming || !Number.isInteger(step) || step<0 || step>=steps.length) return
    if (Date.now() >= this.until) return this.clearGuide('renew')
    this.showStep(step)
  },
  async next() {
    const { index, guide, confirming } = this.data
    if (confirming || !guide || index >= steps.length) return
    if (Date.now() >= this.until) return this.clearGuide('renew')
    const milestone = ['arrived','entered','slippers',null,'room'][index]
    if(guide.delivery_v1 && milestone){
      session.application(milestone,{applicationId:this.applicationId,version:this.version}).catch(()=>{})
    }
    const action = index === 3 && (guide.delivery_v1 || !guide.card_collected) ? 'card' : index === 5 && (guide.delivery_v1 || !guide.completed) ? 'complete' : ''
    if(action==='card'){this.pendingCard=null;clearTimeout(this.retryCardTimer)}
    if (action) {
      const revision = this.revision
      this.setData({ confirming: true, confirmError: '' })
      try {
        const result = await session.application(action, { applicationId: this.applicationId, version: this.version })
        if (revision !== this.revision) return
        if (!result || !result.ok) throw Error('NOT_CONFIRMED')
        this.setData({ confirming: false, guide: { ...this.data.guide,
          door_code:guide.delivery_v1 ? this.data.guide.door_code : null,
          card_collected: action==='complete' ? guide.card_collected : action==='card',
          completed: action==='complete' || !!guide.completed } })
      } catch {
        if (revision !== this.revision) {
          if(action==='card' && guide.delivery_v1 && this.data.status==='offline')this.pendingCard={version:this.version,attempts:0}
          return
        }
        this.setData({ confirming: false, confirmError: '暂未确认，请重试。若仍未成功，请联系工作人员。' })
        if (action==='card' && guide.delivery_v1) {
          this.pendingCard={version:this.version,attempts:0}
          this.scheduleCardRetry()
          this.showStep(4)
          this.setData({confirmError:'领卡进度未同步，将自动重试。'})
        }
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
