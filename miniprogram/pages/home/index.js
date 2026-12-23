const session = require('../../utils/checkin-session')
const buildCheckinTicket = require('../../data/checkin-ticket')
const progress = require('../../utils/checkin-progress')
const entryCopy = require('../../data/checkin-entry-copy')
const selfCheckinDrafts = require('../../utils/self-checkin-drafts')
const copyData = require('../../data/self-checkin-copy')
const globalCopy = require('../../data/global-copy')
const appLocale = require('../../utils/app-locale')
const share = require('../../utils/share')
const timeTheme = require('../../utils/time-theme')
const stayTicket = require('../../utils/stay-ticket')

// 保洁员（后台按微信身份判断）多一个保洁任务入口，排第一位。
function buildServices(home, staying, cleaner) {
  const list = buildGuestServices(home, staying)
  return cleaner ? [{ key: 'cleaning', title: home.cleaning, path: '/cleaning/index/index' }].concat(list) : list
}

// 按入住前后排序；在住时行李寄存最常用，排在第一位。
function buildGuestServices(home, staying) {
  const services = [
    { key: 'pre-arrival', title: home.preArrival, path: '/pages/pre-arrival/index' },
    { key: 'self-checkin', title: home.checkin, path: '/pages/index/index' },
    { key: 'luggage-storage', title: home.luggage, path: '/pages/luggage-storage/index' },
    { key: 'unattended', title: home.unattended, path: '/pages/unattended/index' },
    { key: 'special-cancellation', title: home.specialCancellation, path: '/pages/special-cancellation/index' },
  ]
  // 早到自助寄存面向尚未入住的旅客；在住时排在后面。
  if (!staying) return services
  return [services[2], services[0], services[1], services[4], services[3]]
}

// 图标文件后缀：早晨、中午用深蓝，傍晚、夜晚用浅蓝
const ICON_TONES = { dawn: 'day', noon: 'day', dusk: 'night', night: 'night' }

function buildTicket(text, ticket, locale) {
  if (!ticket || ticket.state !== 'staying') return null
  return {
    bedLabel: stayTicket.formatBed(ticket.room, ticket.bed, locale),
    nightParts: text.night.split('{n}'),
    nights: ticket.nights,
    slipper: ticket.slipper,
  }
}

function formatCheckinDate(locale, value, copy) {
  const parts = String(value || '').match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!parts) return copy.checkinDateUnknown
  if (locale === 'zh-CN') return `${parts[1]}年${Number(parts[2])}月${Number(parts[3])}日`
  return `${parts[1]}-${parts[2]}-${parts[3]}`
}

const initialLocale = 'zh-CN'
const initialSlot = timeTheme.slotOf()

Page(share.withShare('pages/home/index', null, {
  data: {
    locale: initialLocale,
    copy: globalCopy[initialLocale],
    services: buildServices(globalCopy[initialLocale].home, false),
    ticket: null,
    checkinTicket: null,
    tone: ICON_TONES[initialSlot],
    pageStyle: timeTheme.pageStyle(initialSlot),
    dark: timeTheme.SLOTS[initialSlot].dark,
    drafts: [],
    draftModalVisible: false,
  },

  // 草稿弹窗只在首次打开首页和小程序回到前台（App.onShow）时自动弹出；
  // 从其他页面返回首页时保持旅客上次的选择，不再重复打扰。
  onShow() {
    this.applyLocale(appLocale.getLocale())
    this._verifiedApplication = null
    this.setData({ drafts: [], activeDraft: null, draftModalVisible: false })
    if (!this.data.night) this.refreshTicket()
  },

  onHide() { this._refreshId = null; this._verifiedApplication = null },
  onUnload() { this._refreshId = null },

  refreshTicket() {
    const id = {}
    this._refreshId = id
    return stayTicket.refresh().then(() => {
      if (this._refreshId !== id) return
      this._ticketVerified = true
      this.applyLocale(this.data.locale)
      return session.application('status').then(result => {
        if (this._refreshId !== id) return
        this._verifiedApplication = result.status === 'draft' ? result.applicationId : null
        this.setData({ canAbandon: !!this._verifiedApplication && !result.returnReason && !result.started })
        this.refreshDraftModal(this._draftPrompted === true)
        this._draftPrompted = true
        progress.update(result)
        this.applyLocale(this.data.locale)
      })
    }).catch(() => {})
  },

  // 在住状态（入住、退房）和时段随时可能变化，每次显示首页都重新计算。
  applyLocale(locale) {
    const copy = globalCopy[locale] || globalCopy['zh-CN']
    const slot = timeTheme.slotOf()
    const ticket = slot === 'night' && !this._ticketVerified ? null : stayTicket.cached()
    const entry = entryCopy(locale)
    const checkinTicket = buildCheckinTicket(progress.current(), locale, entry)
    const services = buildServices(copy.home, Boolean(ticket), stayTicket.cachedCleaner())
    if (progress.completed()) {
      const checkin = services.find(service => service.key === 'self-checkin')
      if (checkin) {
        services.push({ ...checkin, key: 'new-stay' })
        Object.assign(checkin, { title: entry.guide, path: '/guide/index/index' })
      }
    }
    timeTheme.applyNavigationBar(slot)
    this.setData({
      locale,
      pageStyle: timeTheme.pageStyle(slot),
      hasInvitation: selfCheckinDrafts.listDrafts().some(d => !d.applicationId && !!selfCheckinDrafts.getDraft(d.recordId)?.accessCode),
      entry, checkinTicket,
      night: slot === 'night',
      dark: timeTheme.SLOTS[slot].dark,
      tone: ICON_TONES[slot],
      copy,
      services: checkinTicket ? services.filter(service => service.key !== 'self-checkin') : services,
      ticket: buildTicket(copy.ticket, ticket, locale),
    })
  },

  changeLocale(event) {
    this.applyLocale(event.detail.locale)
    this.refreshDraftModal(true)
  },

  refreshDraftModal(keepVisibility) {
    const locale = this.data.locale
    const copy = this.data.copy.draft
    const drafts = selfCheckinDrafts.listDrafts().filter((draft) => draft.applicationId && draft.applicationId === this._verifiedApplication).map((draft) => {
      // 步骤名称按当前显示语言；草稿本身仍按登记时的语言恢复。
      const text = copyData.locales[locale] || copyData.locales['zh-CN']
      const updated = new Date(draft.updatedAt)
      const now = new Date()
      const sameDay = updated.getFullYear() === now.getFullYear() && updated.getMonth() === now.getMonth() && updated.getDate() === now.getDate()
      const time = `${String(updated.getHours()).padStart(2, '0')}:${String(updated.getMinutes()).padStart(2, '0')}`
      const otherDay = locale === 'zh-CN' ? `${updated.getMonth() + 1}月${updated.getDate()}日 ${time}` : `${String(updated.getMonth() + 1).padStart(2, '0')}-${String(updated.getDate()).padStart(2, '0')} ${time}`
      return {
        ...draft,
        guestName: draft.guestName || copy.nameMissing,
        checkinDateLabel: formatCheckinDate(locale, draft.checkinDate, copy),
        stepLabel: text.stepTitles[draft.step] || text.stepTitles[0],
        lastUpdatedLabel: sameDay ? `${copy.today} ${time}` : otherDay,
      }
    })
    const visible = keepVisibility === true ? this.data.draftModalVisible && drafts.length > 0 : drafts.length > 0
    this.setData({ drafts: drafts.slice(0, 3), activeDraft: drafts[0] || null, draftModalVisible: visible })
  },

  openService(event) {
    const path = event.currentTarget.dataset.path
    if (!path) return
    wx.navigateTo({ url: path })
  },

  resumeDraft(event) {
    this.setData({ draftModalVisible: false })
    const recordId = event.currentTarget.dataset.id
    const draft = selfCheckinDrafts.getDraft(recordId)
    if (!draft || !draft.applicationId || draft.applicationId !== this._verifiedApplication) {
      this.refreshDraftModal()
      wx.showToast({ title: this.data.copy.draft.expired, icon: 'none' })
      return
    }
    const locale = encodeURIComponent(draft.locale || 'zh-CN')
    wx.navigateTo({ url: `/pages/index/index?draft=${encodeURIComponent(recordId)}&locale=${locale}` })
  },

  abandonApplication(event) {
    const recordId = event.currentTarget.dataset.id
    const draft = selfCheckinDrafts.getDraft(recordId)
    if (!this.data.canAbandon || !draft?.applicationId || draft.applicationId !== this._verifiedApplication) return
    return require('../../utils/abandon-checkin')(this, draft.applicationId, recordId, () => {
      this._refreshId = null
      this._verifiedApplication = null
      this.refreshDraftModal(true)
      this.applyLocale(this.data.locale)
    })
  },

  closeDraftModal() {
    this.setData({ draftModalVisible: false })
  },

  stopDraftModal(event) {
    if (event && event.stopPropagation) event.stopPropagation()
  },
}))
