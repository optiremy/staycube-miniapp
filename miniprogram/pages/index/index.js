const auth = require('../../utils/cloudbase-auth')
const progress = require('../../utils/checkin-progress')
const session = require('../../utils/checkin-session')
const entryCopy = require('../../data/checkin-entry-copy')
const copyData = require('../../data/self-checkin-copy')
const stayTicket = require('../../utils/stay-ticket')
const paymentCopies = require('../../data/self-checkin-payment-copy')
const appConfig = require('../../config')
const testModeConfig = require('../../utils/test-mode')
const selfCheckinDrafts = require('../../utils/self-checkin-drafts')
const { compressImageToLimit } = require('../../utils/image-processing')
const { SelfCheckinApiError, selfCheckinApi } = require('../../utils/self-checkin-api')
const paymentApi = require('../../utils/self-checkin-payment')
const {
  normalizeAccessCode,
  getSelfCheckinContactFields,
  validateSelfCheckinStep,
  buildSelfCheckinPayload,
} = require('../../utils/self-checkin-flow')
const globalCopy = require('../../data/global-copy')
const appLocale = require('../../utils/app-locale')
const { COUNTRY_CODES, DEFAULT_COUNTRY_CODE } = require('../../utils/phone-input')
const share = require('../../utils/share')
const timeTheme = require('../../utils/time-theme')

const locales = Object.keys(copyData.locales)
const imageMaxBytes = 2 * 1024 * 1024
const nativePaymentEnabled = appConfig.nativePaymentEnabled === true

Page(share.withShare('pages/index/index', 'checkin', {
  data: {
    screen: 'loading',
    entry: entryCopy('zh-CN'),
    templates: {},
    publicEntry: false,
    locale: 'zh-CN',
    globalText: globalCopy['zh-CN'],
    countryCodes: require('../../utils/phone-input').COUNTRY_LABELS,
    documentType: '',
    docTypeConfirmed: false,
    text: copyData.locales['zh-CN'],
    foreignCopy: null,
    depositCopy: null,
    paymentCopy: paymentCopies['zh-CN'],
    lookupCopy: null,
    lookupErrorTitle: '',
    lookupErrorMessage: '',
    lookupRetryLabel: '',
    testMode: testModeConfig.enabled,
    errorText: '',
    loading: false,
    context: null,
    rules: null,
    step: 0,
    ruleIndex: 0,
    readingSeconds: 3,
    ruleActionLabel: '',
    confirmedRuleIds: [],
    rulesFinalConfirmed: false,
    form: {
      guest_name: '',
      contact_method: 'phone',
      country_code: DEFAULT_COUNTRY_CODE,
      contact: '',
      guest_note: '',
      police_code: '',
      police_completed_confirmed: false,
    },
    signatureReady: false,
    passportPhoto: '',
    visaOrEntryPhoto: '',
    depositProofPhoto: '',
    paymentChannel: nativePaymentEnabled ? 'wechat' : 'other',
    paymentAvailable: nativePaymentEnabled,
    paymentStatus: 'not_started',
    paymentBusy: false,
    signatureLocalPath: '',
    submitting: false,
    photoProcessing: false,
  },

  toggleStepLabels() {
    this.setData({ showStepLabels: !this.data.showStepLabels })
  },

  onLoad(options) {
    this.lookupTimer = null
    this.lookupTask = null
    this._signatureHasInk = false
    this._signatureSize = null
    this._uploaded = {}
    this._uploadIds = { signature: Date.now(), passport: Date.now(), 'visa-or-entry': Date.now(), deposit: Date.now() }
    this._draftTargetId = options && options.draft ? String(options.draft) : ''
    // 草稿按登记时的语言恢复（入住须知按语言下发）；其他情况用全局语言。
    const queryLocale = options && options.locale && locales.includes(options.locale) ? options.locale : ''
    const locale = queryLocale || appLocale.getLocale()
    this._entryOptions = options || {}
    this.setData({ ...this.localeData(locale), screen: 'loading' }, () => {
      if (options?.anotherFrom) {
        this._previousApplicationId=options.anotherFrom
        this.showQualification()
      } else this.beginEntry()
    })
  },

  nextStay() {
    wx.showModal({title:this.data.entry.anotherStay,content:this.data.entry.separateStay,
      success:result=>{
        if(!result.confirm)return
        wx.navigateTo({url:'/pages/index/index?anotherFrom='+encodeURIComponent(this.data.applicationId)})
      }
    })
  },
  previousGuide(event) {
    const {id,ready,summary}=event.currentTarget.dataset
    const path=ready || summary ? '/guide/index/index?previousStay=1&' : '/pages/index/index?'
    wx.navigateTo({url:path+'applicationId='+encodeURIComponent(id)})
  },
  showQualification() {
    this._entryOptions = {}
    this._draftTargetId = ''
    this.setData({ screen: 'eligibility', errorText: '',
      plannedDate: new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10) })
  },

  selectPlannedDate(event) {
    this.setData({ plannedDate: event.detail.value, errorText: '' })
  },

  async copyBindingTicket() {
    if(this.bindingBusy)return
    this.bindingBusy=true
    try {
      const {ticket}=await session.application('bindingTicket')
      if(!ticket)throw Error('missing')
      wx.setClipboardData({data:ticket,success:()=>wx.showModal({title:this.data.locale==='zh-CN'?'换绑码已复制':'Code copied',
        content:this.data.locale==='zh-CN'?'10 分钟内仅发给前台，用于将入住权限转到当前微信。':'Share only with reception within 10 minutes to transfer access to this WeChat account.',showCancel:false})})
    }catch{wx.showToast({title:this.data.locale==='zh-CN'?'获取失败，请重试':'Try again',icon:'none'})}
    finally{this.bindingBusy=false}
  },
  startApplication() {
    if (this._entering || this.data.screen !== 'eligibility') return
    return this.beginEntry(true)
  },

  async beginEntry(create = false) {
    if (this._entering) return
    this._entering = true
    this.setData({ screen: 'loading' })
    try {
      const options = this._entryOptions
      const draft = this._draftTargetId && selfCheckinDrafts.getDraft(this._draftTargetId)
      if (this._draftTargetId && !draft) throw new Error('DRAFT_MISSING')
      if (!options.applicationId && !draft?.applicationId && !draft?.publicEntry &&
          (draft?.accessCode || options.invitation || options.code || options.scene || this._invite)) {
        const code = this._invite || options.code || decodeURIComponent(options.scene || '')
        if (/^[0-9]{6}$/.test(code)) return await this.verifyInvitation(code)
        this.setData({ screen: 'invitation' })
        return
      }
      if (draft && (!draft.publicEntry || !draft.applicationId)) throw new Error('APPLICATION_NOT_FOUND')
      const applicationId = draft?.applicationId || options.applicationId
      const start = !applicationId && create === true
      const prepare = async () => {
        const fields = { plannedDate: this.data.plannedDate, previousApplicationId: this._previousApplicationId }
        const intent = await session.application('prepareDeposit', fields)
        if (intent.status !== 'reconcileExpired') return intent
        // Reconcile the previous day's payment before allowing another charge.
        const previous = await paymentApi.callPayment('status', intent.token)
        if (previous.status === 'pending') await paymentApi.callPayment('switch', intent.token)
        return session.application('prepareDeposit', fields)
      }
      let result = start ? await prepare() : await session.application('status', applicationId ? { applicationId } : {})
      this._owner = auth.read()?.sub
      if (!start && !applicationId && result.status === 'none' && this._owner) {
        const local = selfCheckinDrafts.listDrafts().map(d => selfCheckinDrafts.getDraft(d.recordId))
          .find(d => d?.unpaid && d.owner === this._owner && !d.previousId && Date.parse(d.expiresAt) > Date.now())
        if (local) {
          this.setData({ plannedDate: local.checkinDate })
          result = await prepare()
        }
      }
      if (result.status === 'unpaid' && !applicationId) {
        if (!result.recordId || !result.token) throw Error('PAYMENT_REFERENCE_MISSING')
        this._recordId = result.recordId
        this._paymentExpiry = result.expiresAt
        const local = selfCheckinDrafts.getDraft(result.recordId)
        if (local?.unpaid && local.owner === this._owner && locales.includes(local.locale)) this.setData(this.localeData(local.locale))
        this.setData({ publicEntry: true, applicationId: '', canAbandon: true, templates: result.templates || {} })
        const rules = await selfCheckinApi.getPublicEntryContext(this.data.locale)
        await this.loadContext(false, { ...rules, id: result.recordId, token: result.token, checkin_date: this.data.plannedDate })
        return
      }
      if (!applicationId && result.status === 'none') {
        this.setData({otherGuides:result.otherGuides||[]})
        this.setData({ screen: 'eligibility', errorText: '',
          plannedDate: this.data.plannedDate || new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10) })
        return
      }
      if (!result.applicationId || (applicationId && applicationId !== result.applicationId)) throw new Error('APPLICATION_NOT_FOUND')
      this._previousApplicationId=undefined
      this.setData({anotherStay:!!result.anotherStay,otherGuides:result.otherGuides||[]})
      this._recordId = result.recordId
      if (!this._recordId || (this._draftTargetId && this._draftTargetId !== result.recordId)) throw new Error('RECORD_MISMATCH')
      progress.update(result)
      this._previousProof = result.previousProof || ''
      this.setData({ canWithdraw: !!result.canWithdraw, canAbandon: result.status === 'draft' && !result.returnReason && !result.started,
        returnReason: result.returnReason ? [result.fields?.join('、'), result.returnReason].filter(Boolean).join(' · ') : '', hasProof: !!result.previousProof, policeRetry: false,
        publicEntry: true, applicationId: result.applicationId, templates: result.templates || {} })
      if (options.event === 'pending' && options.applicationId === result.applicationId && !this._opened) {
        this._opened = true
        session.application('opened', { applicationId, event: 'pending' }).catch(() => {})
      }
      if (['police_retry', 'passport_retry'].includes(result.status)) {
        this.setData({ screen: 'form', step: 3, documentType: result.status === 'passport_retry' ? 'passport' : 'mainland_id',
          docTypeConfirmed: true, documentCorrection: !!result.documentCorrection,
          policeRetry: true, form: { police_code: '', police_completed_confirmed: false } })
        return
      }
      if (result.status === 'no_booking') {
        selfCheckinDrafts.removeDraft(result.recordId)
        this.setData({ screen: 'noBooking' })
        return
      }
      if (['submitted', 'ready', 'done'].includes(result.status)) {
        selfCheckinDrafts.removeDraft(result.recordId)
        if (result.status === 'done' && !result.guideAvailable && !result.guideExpired && !result.anotherStay) {
          this.returnHome()
          return
        }
        this.setData({ screen: 'submitted', guideReady: !!result.guideAvailable, reviewed: !!result.reviewed, guideExpired: !!result.guideExpired })
        return
      }
      if (result.status !== 'draft') throw new Error('APPLICATION_INVALID')
      const savedDraft = selfCheckinDrafts.getDraft(result.recordId)
      this._draftTargetId = savedDraft?.applicationId === result.applicationId ? result.recordId : ''
      if ((this._draftTargetId || (savedDraft?.unpaid && savedDraft.owner === this._owner)) && locales.includes(savedDraft.locale)) this.setData(this.localeData(savedDraft.locale))
      await this.loadContext(false)
    } catch (error) {
      const reason = this.data.entry.eligibility[error.data?.code]
      if (reason) {
        this.setData({ screen: 'eligibility', errorText: error.data?.code === 'ENTRY_ENDED' && error.data.ticket ? reason + ' · ' + error.data.ticket.slice(0, 8) : reason })
        return
      }
      const closed = !this._draftTargetId && !this._entryOptions?.applicationId && error.data?.code === 'ENTRY_CLOSED'
      if (closed) this.setData({ publicEntry: false })
      this.setData({ screen: 'entryError', closed })
    } finally {
      this._entering = false
    }
  },

  openGuide() {
    const id = this.data.applicationId
    if (id) wx.navigateTo({ url: '/guide/index/index?applicationId=' + encodeURIComponent(id) })
  },

  async subscribe(event) {
    if (this.data.subscribing) return
    const type = event.currentTarget.dataset.event
    const template = this.data.templates[type]
    if (!template || !this.data.applicationId || this.data[type + 'Subscribed']) return
    this.setData({ subscribing: true })
    try {
      const accepted = await session.subscribe(this.data.applicationId, type, template)
      this.setData({ [type + 'Subscribed']: accepted })
      wx.showToast({ title: accepted ? this.data.entry.subscribed : this.data.entry.declined, icon: 'none' })
    } catch {
      wx.showToast({ title: this.data.entry.declined, icon: 'none' })
    } finally {
      this.setData({ subscribing: false })
    }
  },

  localeData(locale) {
    return {
      locale,
      entry: entryCopy(locale),
      text: copyData.locales[locale],
      publicDepositTitle: copyData.locales[locale].depositSectionTitle.replace(/^5[.]/, '4.'),
      publicPoliceTitle: copyData.locales[locale].policeSectionTitle.replace(/^4[.]/, '5.'),
      publicPassportTitle: copyData.foreignDocuments[locale].sectionTitle.replace(/^4[.]/, '5.'),
      globalText: globalCopy[locale],
      foreignCopy: copyData.foreignDocuments[locale],
      depositCopy: copyData.depositProof[locale],
      paymentCopy: paymentCopies[locale],
      lookupCopy: copyData.lookupErrors[locale],
    }
  },

  // 只在加载失败页可切换；进入登记后入住须知已按语言加载。
  changeLocale(event) {
    const locale = event.detail.locale
    if (!locales.includes(locale) || !['entryError', 'lookupError', 'invitation', 'eligibility'].includes(this.data.screen)) return
    const update = { ...this.localeData(locale), errorText: '' }
    if (this.data.screen === 'lookupError') {
      const copy = update.lookupCopy && update.lookupCopy[this.data.lookupErrorKind]
      if (copy) Object.assign(update, { lookupErrorTitle: copy.title, lookupErrorMessage: copy.message, lookupRetryLabel: copy.retryLabel })
    }
    this.setData(update)
  },

  abandonApplication() {
    const allowed = this.data.screen === 'submitted' ? this.data.canWithdraw : this.data.screen === 'form' && this.data.canAbandon
    if (!allowed || !this.data.publicEntry || this.data.policeRetry) return
    if (!this.data.applicationId) {
      if (this.data.paymentBusy || this._savingReceipt) return
      const { abandon, abandonPrompt } = this.data.entry
      return wx.showModal({ title: abandon, content: abandonPrompt, success: res => {
        if (!res.confirm || this.data.applicationId || this.data.paymentBusy || this._savingReceipt) return
        this._abandoned = true
        clearTimeout(this.draftSaveTimer)
        selfCheckinDrafts.removeDraft(this._recordId)
        this.returnHome()
      } })
    }
    return require('../../utils/abandon-checkin')(this, this.data.applicationId, this._recordId, () => {
      this._abandoned = true
      clearTimeout(this.draftSaveTimer)
      this.returnHome()
    })
  },

  returnHome() {
    this.stopRuleTimer()
    if (getCurrentPages().length > 1) wx.navigateBack()
    else wx.reLaunch({ url: '/pages/home/index' })
  },

  updateContactMethod(event) {
    const method = event.detail.value
    if (this.data.locale === 'zh-CN') return
    if (!['phone', 'email'].includes(method) || method === this.data.form.contact_method) return
    this.setData({ 'form.contact_method': method, 'form.contact': '', errorText: '' })
    this.queueDraftSave()
  },

  updateCountryCode(event) {
    const countryCode = COUNTRY_CODES[Number(event.detail.value)]
    if (!countryCode) return
    this.setData({ 'form.country_code': countryCode, errorText: '' })
    this.queueDraftSave()
  },

  selectDocumentType(event) {
    const documentType = event.currentTarget.dataset.type
    if (!['mainland_id', 'passport'].includes(documentType)) return
    this.setData({ documentType, errorText: '' })
    this.queueDraftSave()
  },

  onShow() {
    if (this._owner && auth.read()?.sub !== this._owner) {
      this.stopRuleTimer()
      this.setData({ screen: 'loading', context: null, form: {} })
      wx.reLaunch({ url: '/pages/home/index' })
      return
    }
    this.setData(timeTheme.themeData())
    if (this.data.step === 1 && this.data.screen === 'form') this.startRuleTimer()
    if (this.data.step === 4 && this.data.screen === 'form' && this.data.paymentChannel === 'wechat' && !this.data.testMode) this.refreshPaymentStatus()
  },

  onHide() {
    this.stopRuleTimer()
    this.persistDraftSnapshot()
  },

  onUnload() {
    this.stopRuleTimer()
    this.persistDraftSnapshot()
  },

  inputInvitation(event) {
    this._enteredCode = event.detail.value
  },

  continueInvitation() {
    return this.verifyInvitation(this._enteredCode)
  },

  async verifyInvitation(value) {
    if (this.lookupTask) return
    const code = String(value || '').trim()
    if (!/^[0-9]{6}$/.test(code)) {
      this.setData({ screen: 'invitation', errorText: this.data.lookupCopy.code.title })
      return
    }
    this._enteredCode = ''
    this._invite = code
    await this.loadContext(false)
  },

  async loadContext(reconciliation, unpaidContext) {
    this.lookupTask = true
    this.setData({ loading: true, screen: reconciliation ? this.data.screen : 'loading', errorText: '' })
    try {
      const lookup = unpaidContext ? { state: 'active', context: unpaidContext } : this._invite
        ? await selfCheckinApi.getPublicContextByAccessCode(this._invite, this.data.locale)
        : await selfCheckinApi.getMyContext(this.data.applicationId, this.data.locale)
      if (this._invite) {
        const id = lookup.context?.id
        const saved = selfCheckinDrafts.getDraft(id)
        const owner = auth.read()?.sub
        if (lookup.state !== 'active' || !owner || (this._draftTargetId && this._draftTargetId !== id) ||
            (saved && (saved.publicEntry || saved.applicationId || saved.accessCode !== this._invite ||
              (saved.owner && saved.owner !== owner)))) {
          const failure = lookup.state === 'expired' ? 'expired' : 'code'
          this.setData({ screen: 'invitation', loading: false, errorText: this.data.lookupCopy[failure].title })
          return null
        }
        this._owner = owner
        if (saved && locales.includes(saved.locale) && saved.locale !== this.data.locale) {
          this.setData(this.localeData(saved.locale))
          return await this.loadContext(reconciliation)
        }
      }
      if (lookup.state === 'expired') {
        this.setData({ screen: 'entryError', loading: false })
        return null
      }
      if (lookup.state === 'not_found') {
        this.setData({ screen: 'entryError', loading: false })
        return null
      }
      const context = lookup.context
      if (this.data.publicEntry && context.id !== this._recordId) throw new Error('APPLICATION_MISMATCH')
      if (context.signature_record_id && context.status !== 'need_more_info') {
        if (this.data.publicEntry) progress.update({ applicationId: this.data.applicationId, status: 'submitted' })
        selfCheckinDrafts.removeDraft(context.id)
        this.setData({ context, screen: 'submitted', loading: false, submissionUncertain: false,
          })
        return context
      }
      if (!reconciliation) {
        if (this._draftTargetId && context.id !== this._draftTargetId) {
          this.setData({ loading: false, screen: 'entryError', errorText: this.data.text.draftMismatch })
          return null
        }
        this._signatureHasInk = false
        this._restoreSignaturePath = ''
        this._uploaded = { depositProofPath: this._previousProof || '' }
        this.setData({
          testMode: testModeConfig.enabled,
          context,
          rules: context.rules_locale,
          screen: 'form',
          loading: false,
          step: 0,
          ruleIndex: 0,
          confirmedRuleIds: [],
          rulesFinalConfirmed: false,
          signatureReady: false,
          passportPhoto: '',
          visaOrEntryPhoto: '',
          depositProofPhoto: '',
          paymentChannel: !this._previousProof && nativePaymentEnabled ? 'wechat' : 'other',
          paymentStatus: 'not_started',
          signatureLocalPath: '',
          submissionUncertain: false,
          documentType: '',
          docTypeConfirmed: false,
          form: {
            guest_name: context.guest_name || '',
            country_code: DEFAULT_COUNTRY_CODE,
            ...getSelfCheckinContactFields(context.contact, this.data.locale),
            guest_note: context.guest_note || '',
            police_code: '',
            police_completed_confirmed: false,
          },
        })
        const draft = selfCheckinDrafts.getDraft(context.id)
        if (draft && (this._invite || (draft.publicEntry && (draft.unpaid ? this._owner && draft.owner === this._owner : draft.applicationId === this.data.applicationId))) &&
            (draft.previousSignatureId || null) === (context.signature_record_id || null)) {
          this._draftTargetId = ''
          await this.restoreDraft(context, draft)
        }
        else if (this._draftTargetId) this.setData({ errorText: this.data.text.draftNotFound })
      }
      return context
    } catch (error) {
      const kind = error instanceof SelfCheckinApiError ? error.kind : 'service'
      if (reconciliation) return null
      this.setLookupError(kind === 'expired' ? 'expired' : kind)
      return null
    } finally {
      this.lookupTask = null
      if (this.data.loading) this.setData({ loading: false })
    }
  },

  retryLookup() {
    if (!this.lookupTask) this.beginEntry()
  },

  async restoreDraft(context, draft) {
    const state = draft.state || {}
    const files = draft.files || {}
    const [signatureExists, passportExists, visaExists, depositExists] = await Promise.all([
      selfCheckinDrafts.fileExists(files.signature),
      selfCheckinDrafts.fileExists(files.passport),
      selfCheckinDrafts.fileExists(files.visaOrEntry),
      selfCheckinDrafts.fileExists(files.depositProof),
    ])
    const rulesChanged = draft.rulesVersion !== context.rules_version
    this._uploaded = { depositProofPath: this._previousProof || '', ...(draft.uploaded || {}) }
    if (rulesChanged) this._uploaded.signaturePath = ''
    this._restoreSignaturePath = !rulesChanged && signatureExists ? files.signature : ''
    if (rulesChanged && files.signature) selfCheckinDrafts.removeDraftFile(files.signature, context.id)
    let step = Math.max(0, Math.min(4, Number(draft.step) || 0))
    let confirmedRuleIds = rulesChanged ? [] : state.confirmedRuleIds || []
    let rulesFinalConfirmed = rulesChanged ? false : Boolean(state.rulesFinalConfirmed)
    if (!rulesFinalConfirmed) step = Math.min(step, 1)
    if (rulesFinalConfirmed && !signatureExists && !this._uploaded.signaturePath) step = Math.min(step, 2)
    const restoredFiles = {
      passportPhoto: passportExists ? files.passport : '',
      visaOrEntryPhoto: visaExists ? files.visaOrEntry : '',
      depositProofPhoto: depositExists ? files.depositProof : '',
      signatureLocalPath: !rulesChanged && signatureExists ? files.signature : '',
    }
    const savedForm = state.form
    const form = savedForm ? { ...this.data.form, contact_method: 'phone', ...savedForm } : this.data.form
    const needsPhone = (this.data.locale === 'zh-CN') &&
      (form.contact_method === 'email' || String(form.contact || '').includes('@'))
    const resumeState = {
      form, rules: this.data.rules, confirmedRuleIds, rulesFinalConfirmed, locale: this.data.locale,
      signaturePath: restoredFiles.signatureLocalPath || this._uploaded.signaturePath,
      passportPath: restoredFiles.passportPhoto || this._uploaded.passportPath,
      visaOrEntryPath: restoredFiles.visaOrEntryPhoto || this._uploaded.visaOrEntryPath,
    }
    const flow = this.data.publicEntry ? [0, 1, 2, 4, 3] : [0, 1, 2, 3, 4]
    // Payment is reconciled from the server on resume; a local draft is not a receipt.
    // Include the local photo only to decide which validated form step to restore.
    resumeState.paymentChannel = state.paymentChannel || (this._previousProof || depositExists || !nativePaymentEnabled ? 'other' : 'wechat')
    resumeState.depositProofPath = restoredFiles.depositProofPhoto || this._uploaded.depositProofPath
    for (const prior of flow.slice(0, flow.indexOf(step))) {
      if ((prior === 3 && !state.docTypeConfirmed) || validateSelfCheckinStep(prior, state.documentType, resumeState)) {
        step = prior
        break
      }
    }
    if (needsPhone) step = 0
    this.setData({
      form: needsPhone ? { ...form, contact_method: 'phone', contact: '' } : form,
      documentType: state.documentType || '',
      docTypeConfirmed: Boolean(state.documentType && state.docTypeConfirmed),
      step,
      ruleIndex: rulesChanged ? 0 : Math.max(0, Number(state.ruleIndex) || 0),
      confirmedRuleIds,
      rulesFinalConfirmed,
      ...restoredFiles,
      paymentChannel: resumeState.paymentChannel,
      paymentStatus: 'not_started',
      errorText: '',
    }, () => {
      if (this.data.step === 1) this.startRuleTimer()
      if (this.data.step === 2 && this.data.rulesFinalConfirmed) this.initSignatureCanvas()
      if (this.data.step === 4 && this.data.paymentChannel === 'wechat' && !this.data.testMode) this.refreshPaymentStatus()
      this.persistDraftSnapshot()
    })
    if (rulesChanged) this.setData({ errorText: this.data.text.rulesChanged })
  },

  queueDraftSave() {
    if (this.draftSaveTimer) clearTimeout(this.draftSaveTimer)
    this.draftSaveTimer = setTimeout(() => {
      this.draftSaveTimer = null
      this.persistDraftSnapshot()
    }, 250)
  },

  persistDraftSnapshot() {
    if (this._abandoned) return
    const context = this.data.context
    if (!context || !context.id || this.data.testMode || this.data.screen !== 'form') return
    const state = {
      form: this.data.form,
      confirmedRuleIds: this.data.confirmedRuleIds,
      rulesFinalConfirmed: this.data.rulesFinalConfirmed,
      paymentChannel: this.data.paymentChannel,
      documentType: this.data.documentType,
      docTypeConfirmed: this.data.docTypeConfirmed,
    }
    const hasProgress = this.data.step > 0
      || Boolean(String(this.data.form.guest_name || '').trim())
      || Boolean(String(this.data.form.contact || '').trim())
      || Boolean(String(this.data.form.guest_note || '').trim())
      || this.data.confirmedRuleIds.length > 0
      || this.data.rulesFinalConfirmed
      || Boolean(this.data.passportPhoto || this.data.visaOrEntryPhoto || this.data.depositProofPhoto || this.data.signatureLocalPath)
    if (!hasProgress) return
    const saved = selfCheckinDrafts.saveDraft(context.id, {
      locale: this.data.locale,
      ...(this._invite ? { accessCode: this._invite, owner: this._owner } : {}),
      publicEntry: this.data.publicEntry,
      ...(this.data.publicEntry && !this.data.applicationId ? {
        unpaid: true, owner: this._owner, expiresAt: this._paymentExpiry, previousId: this._previousApplicationId,
      } : {}),
      previousSignatureId: context.signature_record_id || null,
      applicationId: this.data.applicationId,
      checkinDate: context.checkin_date || '',
      rulesVersion: context.rules_version,
      step: this.data.step,
      state,
      files: {
        signature: this.data.signatureLocalPath,
        passport: this.data.passportPhoto,
        visaOrEntry: this.data.visaOrEntryPhoto,
        depositProof: this.data.depositProofPhoto,
      },
      uploaded: this._uploaded,
    })
    if (saved && this.data.applicationId && this.data.publicEntry && !this.data.policeRetry) {
      progress.update({ applicationId: this.data.applicationId, status: 'draft', started: true })
    }
    if (!saved && !this._draftSaveFailed) {
      this._draftSaveFailed = true
      this.setData({ errorText: this.data.text.draftSaveFailed })
    } else if (saved) this._draftSaveFailed = false
  },

  async persistSignatureDraft() {
    const context = this.data.context
    if (!context || !context.id || !this._signatureHasInk || !this.signatureCanvas) return
    try {
      const tempPath = await this.canvasToTempFile()
      const persistentPath = await selfCheckinDrafts.copyFileToDraft(tempPath, context.id, 'signature')
      const oldPath = this.data.signatureLocalPath
      this.setData({ signatureLocalPath: persistentPath }, () => this.persistDraftSnapshot())
      if (oldPath && oldPath !== persistentPath) selfCheckinDrafts.removeDraftFile(oldPath, context.id)
    } catch {}
  },

  setLookupError(kind) {
    const copy = this.data.lookupCopy && this.data.lookupCopy[kind]
    this.setData({
      screen: 'lookupError',
      loading: false,
      lookupErrorKind: kind,
      lookupErrorTitle: copy ? copy.title : this.data.text.unavailableTitle,
      lookupErrorMessage: copy ? copy.message : this.data.text.unavailableMessage,
      lookupRetryLabel: copy ? copy.retryLabel : this.data.text.enterFlowLabel,
    })
  },

  updateForm(event) {
    const field = event.currentTarget.dataset.field
    if (!['contact', 'guest_note'].includes(field) && !(field === 'guest_name' && this.data.publicEntry)) return
    this.setData({ [`form.${field}`]: event.detail.value, errorText: '' })
    this.queueDraftSave()
  },

  updatePoliceCode(event) {
    this.setData({ 'form.police_code': normalizeAccessCode(event.detail.value), errorText: '' })
    this.queueDraftSave()
  },

  togglePoliceComplete(event) {
    this.setData({ 'form.police_completed_confirmed': Array.isArray(event.detail.value) && event.detail.value.includes('complete'), errorText: '' })
    this.queueDraftSave()
  },

  currentState() {
    return {
      form: this.data.form,
      rules: this.data.rules,
      confirmedRuleIds: this.data.confirmedRuleIds,
      rulesFinalConfirmed: this.data.rulesFinalConfirmed,
      signaturePath: this._uploaded.signaturePath || (this.data.signatureLocalPath ? 'pending-signature' : '') || (this._signatureHasInk ? 'pending-signature' : ''),
      passportPath: this._uploaded.passportPath || (this.data.passportPhoto ? 'pending-passport' : ''),
      visaOrEntryPath: this._uploaded.visaOrEntryPath || (this.data.visaOrEntryPhoto ? 'pending-visa' : ''),
      depositProofPath: this._uploaded.depositProofPath || (this.data.depositProofPhoto ? 'pending-deposit-proof' : ''),
      paymentChannel: this.data.paymentChannel,
      paymentStatus: this.data.paymentStatus,
      documentType: this.data.documentType,
      locale: this.data.locale,
    }
  },

  validationMessage(key) {
    const { text, foreignCopy, depositCopy, globalText, form } = this.data
    const messages = {
      basicInfo: text.basicInfoError,
      guestNameMissing: this.data.publicEntry ? this.data.entry.name : text.nameMissingError,
      contactEmail: globalText.phone.emailInvalid,
      contactPhone: form.country_code === '+86' ? globalText.phone.invalidMainland : globalText.phone.invalid,
      documentType: globalText.documentType.required,
      rules: text.rulesIncompleteError,
      signature: text.signatureError,
      policeCode: text.policeCodeError,
      policeComplete: text.policeCompleteError,
      foreignDocuments: foreignCopy && foreignCopy.missingError,
      depositProof: depositCopy && depositCopy.missingError,
      depositPayment: ['pending', 'uncertain'].includes(this.data.paymentStatus) ? this.data.paymentCopy.pending : this.data.paymentCopy.required,
    }
    return messages[key] || text.submitError
  },

  async goNext() {
    if (this._savingReceipt || this._entering || this.data.paymentBusy) return
    if (this.data.step === 3 && !this.data.docTypeConfirmed) {
      if (!this.data.documentType) {
        this.setData({ errorText: this.data.globalText.documentType.required })
        return
      }
      this.setData({ docTypeConfirmed: true, errorText: '' }, () => this.persistDraftSnapshot())
      return
    }
    const key = validateSelfCheckinStep(this.data.step, this.data.documentType, this.currentState())
    if (key) {
      this.setData({ errorText: this.validationMessage(key) })
      return
    }
    if (this.data.step === 2 && this._signatureHasInk && !this.data.signatureLocalPath) {
      await this.persistSignatureDraft()
      if (!this.data.signatureLocalPath && !this._uploaded.signaturePath) {
        this.setData({ errorText: this.data.text.draftSaveFailed })
        return
      }
    }
    if (this.data.publicEntry && !this.data.testMode && this.data.step === 4 && this.data.paymentChannel === 'other' &&
        this.data.depositProofPhoto && !this._savingReceipt) {
      this._savingReceipt = true
      try {
        const path = await this.uploadIfNeeded('depositProofPath', 'deposit', this._recordId, this.data.depositProofPhoto)
        if (!this.data.applicationId) await this.attachDeposit(path)
        else await session.request('/rest/v1/rpc/checkin_v1_save_draft_receipt', { p_application: this.data.applicationId, p_path: path })
        this._previousProof = path
        this.setData({ hasProof: true, canAbandon: false })
      } catch {
        this.setData({ errorText: this.data.text.submitError })
        return
      } finally { this._savingReceipt = false }
    }
    if (this.data.step === 4 && this.data.publicEntry && !this.data.testMode && !this.data.applicationId) {
      this.setData({ errorText: this.data.text.submitError })
      return
    }
    const nextStep = this.data.publicEntry
      ? (this.data.step === 2 ? 4 : this.data.step === 4 ? 3 : Math.min(2, this.data.step + 1))
      : Math.min(4, this.data.step + 1)
    this.setData({ errorText: '', step: nextStep }, () => {
      if (this.data.step === 1) this.startRuleTimer()
      if (this.data.step === 2 && this.data.rulesFinalConfirmed) this.initSignatureCanvas()
      if (this.data.step === 4 && (this.data.publicEntry || this.data.returnReason || this._invite) && this.data.paymentChannel === 'wechat') this.refreshPaymentStatus()
      this.persistDraftSnapshot()
    })
  },

  goBack() {
    if (this.data.step === 3 && this.data.docTypeConfirmed) {
      this.setData({ docTypeConfirmed: false, errorText: '' }, () => this.persistDraftSnapshot())
      return
    }
    const previousStep = this.data.publicEntry
      ? (this.data.step === 4 ? 2 : this.data.step === 3 ? 4 : Math.max(0, this.data.step - 1))
      : Math.max(0, this.data.step - 1)
    if (previousStep === 2 && this.data.rulesFinalConfirmed) this._restoreSignaturePath = this.data.signatureLocalPath
    this.setData({ errorText: '', step: previousStep }, () => {
      if (this.data.step === 1) this.startRuleTimer()
      if (this.data.step === 2 && this.data.rulesFinalConfirmed) this.initSignatureCanvas()
      if (this.data.step === 4 && this.data.returnReason && this.data.paymentChannel === 'wechat') this.refreshPaymentStatus()
      this.persistDraftSnapshot()
    })
  },

  stopRuleTimer() {
    if (this.ruleTimer) clearInterval(this.ruleTimer)
    this.ruleTimer = null
  },

  startRuleTimer() {
    this.stopRuleTimer()
    const rule = this.data.rules && this.data.rules.items[this.data.ruleIndex]
    if (!rule) return
    const endAt = Date.now() + 3000
    const update = () => {
      const seconds = Math.max(0, Math.ceil((endAt - Date.now()) / 1000))
      const label = (this.data.rules && this.data.rules.confirmLabel) || this.data.text.nextRuleLabel
      this.setData({ readingSeconds: seconds, ruleActionLabel: seconds ? `${label} (${seconds}s)` : label })
      if (!seconds) this.stopRuleTimer()
    }
    update()
    this.ruleTimer = setInterval(update, 200)
  },

  previousRule() {
    if (this.data.ruleIndex === 0) {
      this.stopRuleTimer()
      this.goBack()
      return
    }
    this.setData({ ruleIndex: this.data.ruleIndex - 1 }, () => this.startRuleTimer())
  },

  confirmRule() {
    if (this.data.readingSeconds > 0) return
    const rule = this.data.rules.items[this.data.ruleIndex]
    const confirmedRuleIds = this.data.confirmedRuleIds.filter((id) => id !== rule.id).concat(rule.id)
    if (this.data.ruleIndex < this.data.rules.items.length - 1) {
      this.setData({ confirmedRuleIds, ruleIndex: this.data.ruleIndex + 1 }, () => this.startRuleTimer())
      this.queueDraftSave()
      return
    }
    this.stopRuleTimer()
    this.setData({ confirmedRuleIds, step: 2, errorText: '' }, () => {
      if (this.data.rulesFinalConfirmed) this.initSignatureCanvas()
      this.persistDraftSnapshot()
    })
  },

  toggleRulesFinal(event) {
    const checked = Array.isArray(event.detail.value) && event.detail.value.includes('confirmed')
    this._uploaded.signaturePath = ''
    this._uploadIds.signature = Date.now()
    this._signatureHasInk = false
    this._signatureSize = null
    if (this.data.signatureLocalPath && this.data.context) selfCheckinDrafts.removeDraftFile(this.data.signatureLocalPath, this.data.context.id)
    this.setData({ rulesFinalConfirmed: checked, signatureReady: false, signatureLocalPath: '', errorText: '' }, () => {
      if (checked) this.initSignatureCanvas()
      this.queueDraftSave()
    })
  },

  initSignatureCanvas() {
    if (!this.data.rulesFinalConfirmed) return
    this.createSelectorQuery().select('#signature-canvas').fields({ node: true, size: true }).exec((result) => {
      const item = result && result[0]
      if (!item || !item.node) return
      const canvas = item.node
      const dpr = wx.getSystemInfoSync().pixelRatio || 1
      canvas.width = item.width * dpr
      canvas.height = item.height * dpr
      const ctx = canvas.getContext('2d')
      ctx.scale(dpr, dpr)
      ctx.lineWidth = 2.4
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      ctx.strokeStyle = '#0B1F44'
      this.signatureCanvas = canvas
      this.signatureContext = ctx
      this._signatureSize = { width: item.width, height: item.height }
      this._signatureHasInk = false
      this.setData({ signatureReady: true })
      if (this._restoreSignaturePath) {
        const image = canvas.createImage()
        const restorePath = this._restoreSignaturePath
        image.onload = () => {
          ctx.drawImage(image, 0, 0, item.width, item.height)
          this._signatureHasInk = true
          this._restoreSignaturePath = ''
        }
        image.onerror = () => { this._restoreSignaturePath = '' }
        image.src = restorePath
      }
    })
  },

  touchPoint(event) {
    const touch = event.changedTouches && event.changedTouches[0]
    if (!touch || !this._signatureSize) return null
    return { x: touch.x, y: touch.y }
  },

  signatureStart(event) {
    if (!this.signatureContext || !this.data.rulesFinalConfirmed) return
    const point = this.touchPoint(event)
    if (!point) return
    if (this._uploaded.signaturePath) {
      this._uploaded.signaturePath = ''
      this._uploadIds.signature = Date.now()
    }
    this.signatureContext.beginPath()
    this.signatureContext.moveTo(point.x, point.y)
    this._signatureHasInk = true
    this.setData({ errorText: '' })
  },

  signatureMove(event) {
    if (!this.signatureContext || !this._signatureHasInk) return
    const point = this.touchPoint(event)
    if (!point) return
    this.signatureContext.lineTo(point.x, point.y)
    this.signatureContext.stroke()
  },

  signatureEnd() {
    this.persistSignatureDraft()
  },

  clearSignature() {
    if (!this.signatureContext || !this._signatureSize) return
    this.signatureContext.clearRect(0, 0, this._signatureSize.width, this._signatureSize.height)
    this._signatureHasInk = false
    this._uploaded.signaturePath = ''
    this._uploadIds.signature = Date.now()
    if (this.data.signatureLocalPath && this.data.context) selfCheckinDrafts.removeDraftFile(this.data.signatureLocalPath, this.data.context.id)
    this.setData({ signatureReady: true, signatureLocalPath: '', errorText: '' }, () => this.persistDraftSnapshot())
  },

  canvasToTempFile() {
    return new Promise((resolve, reject) => {
      if (!this.signatureCanvas || !this._signatureHasInk) return reject(new Error('signature'))
      wx.canvasToTempFilePath({
        canvas: this.signatureCanvas,
        fileType: 'png',
        success: (result) => resolve(result.tempFilePath),
        fail: reject,
      })
    })
  },

  getPhotoCanvas() {
    return new Promise((resolve, reject) => {
      wx.createSelectorQuery().in(this).select('#photo-processing-canvas').fields({ node: true }).exec((result) => {
        const canvas = result && result[0] && result[0].node
        if (canvas) resolve(canvas)
        else reject(new Error('image-processing-failed'))
      })
    })
  },

  choosePhoto(event) {
    if (this.data.photoProcessing || this.data.submitting) return
    const kind = event && event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.kind
    if (!['passport', 'visaOrEntry', 'depositProof'].includes(kind)) return
    const albumOnly = kind === 'depositProof'
    wx.chooseImage({
      count: 1,
      sizeType: ['compressed'],
      sourceType: albumOnly ? ['album'] : ['album', 'camera'],
      success: async (result) => {
        this.setData({ photoProcessing: true })
        try {
          wx.showLoading({ title: this.data.text.processingPhoto, mask: true })
          const canvas = await this.getPhotoCanvas()
          const path = await compressImageToLimit(result.tempFilePaths[0], imageMaxBytes, { canvas, maxLongEdge: 2600, minLongEdge: 1200 })
          const fileKind = kind === 'visaOrEntry' ? 'visa-or-entry' : kind === 'depositProof' ? 'deposit' : kind
          this._uploadIds[fileKind] = Date.now()
          const persistentPath = await selfCheckinDrafts.copyFileToDraft(path, this.data.context?.id || this._recordId, fileKind)
          const patch = { errorText: '' }
          const field = kind === 'passport' ? 'passportPhoto' : kind === 'visaOrEntry' ? 'visaOrEntryPhoto' : 'depositProofPhoto'
          if (this.data[field]) selfCheckinDrafts.removeDraftFile(this.data[field], this.data.context?.id || this._recordId)
          patch[field] = persistentPath
          this.setData(patch)
          if (kind === 'passport') this._uploaded.passportPath = ''
          if (kind === 'visaOrEntry') this._uploaded.visaOrEntryPath = ''
          if (kind === 'depositProof') this._uploaded.depositProofPath = ''
          this.persistDraftSnapshot()
        } catch {
          const message = kind === 'depositProof' ? this.data.depositCopy.compressionError : this.data.foreignCopy.compressionError
          this.setData({ errorText: message })
        } finally {
          this.setData({ photoProcessing: false })
          wx.hideLoading()
        }
      },
    })
  },

  previewPhoto(event) {
    const path = event.currentTarget.dataset.path
    if (path) wx.previewImage({ current: path, urls: [path] })
  },

  previewQrImage(event) {
    const imagePath = event.currentTarget.dataset.path
    if (!imagePath) return
    wx.previewImage({ current: imagePath, urls: [imagePath], showmenu: true })
  },

  async uploadIfNeeded(name, bucketKind, recordId, sourcePath) {
    if (this._uploaded[name]) return this._uploaded[name]
    let path
    try {
      if (bucketKind === 'signature') path = await selfCheckinApi.uploadGuestSignature(recordId, sourcePath, this._uploadIds.signature)
      else if (bucketKind === 'passport' || bucketKind === 'visa-or-entry') path = await selfCheckinApi.uploadGuestForeignDocument(recordId, bucketKind, sourcePath, this._uploadIds[bucketKind])
      else path = await selfCheckinApi.uploadGuestDepositProof(recordId, sourcePath, this._uploadIds.deposit)
    } catch (error) {
      // 超时的上传可能已落盘；重试换新路径，避免同名文件冲突导致一直失败。
      this._uploadIds[bucketKind] = Date.now()
      throw error
    }
    this._uploaded[name] = path
    this.persistDraftSnapshot()
    return path
  },

  async attachDeposit(path) {
    if (!this.data.publicEntry || this.data.applicationId) return
    const token = this.data.context.token
    const result = await session.application('depositResult', {
      token, ...(path ? { path, name: this.data.form.guest_name } : {}),
    })
    if (this.data.context?.token !== token || result.recordId !== this._recordId ||
        !result.applicationId || result.status !== 'draft' || (path && result.previousProof !== path)) {
      throw Error('DEPOSIT_NOT_LINKED')
    }
    this._previousApplicationId = undefined
    this.setData({ applicationId: result.applicationId, canAbandon: false, templates: result.templates || {} })
    progress.update(result)
    this.persistDraftSnapshot()
  },

  async refreshPaymentStatus() {
    const token = this.data.context && this.data.context.token
    if (!token || this.data.testMode) return
    const check = this._paymentCheck = {}
    try {
      const result = await paymentApi.callPayment('status', token)
      if (this.data.context?.token !== token || this._paymentCheck !== check) return
      if (result.status === 'paid') await this.attachDeposit()
      if (this._paymentCheck === check) this.setData({ paymentStatus: result.status || 'not_started' })
    } catch {
      if (this.data.context?.token === token && this._paymentCheck === check) this.setData({ paymentStatus: 'uncertain' })
    }
  },

  async payDeposit() {
    if (!nativePaymentEnabled || this.data.paymentBusy || this.data.testMode || this.data.paymentStatus === 'paid') return
    const token = this.data.context && this.data.context.token
    if (!token) return
    this.setData({ paymentBusy: true, errorText: '' })
    try {
      const loginCode = await paymentApi.loginCode()
      const order = await paymentApi.callPayment('create', token, { loginCode, ...(!this.data.applicationId && this.data.publicEntry ? { payerName: this.data.form.guest_name } : {}) })
      if (order.status === 'paid') {
        this._paymentCheck = null
        await this.attachDeposit()
        this.setData({ paymentStatus: 'paid' })
        return
      }
      this.setData({ paymentStatus: 'pending' })
      let cancelled = false
      try { await paymentApi.requestPayment(order.requestPayment) } catch (error) {
        cancelled = /cancel/i.test(String(error && error.errMsg || ''))
      }
      await this.refreshPaymentStatus()
      if (this.data.paymentStatus !== 'paid') this.setData({ errorText: cancelled ? this.data.paymentCopy.cancelled : this.data.paymentCopy.pending })
    } catch {
      this.setData({ errorText: this.data.paymentCopy.payError })
    } finally { this.setData({ paymentBusy: false }) }
  },

  async checkPaymentStatus() {
    if (this.data.paymentBusy || this.data.testMode) return
    this.setData({ paymentBusy: true, errorText: '' })
    try {
      await this.refreshPaymentStatus()
      if (this.data.paymentStatus !== 'paid') this.setData({ errorText: this.data.paymentCopy.pending })
    } finally { this.setData({ paymentBusy: false }) }
  },

  async useOtherPayment() {
    if (this.data.paymentBusy) return
    if (this.data.testMode) {
      this.setData({ paymentChannel: 'other', paymentStatus: 'not_started' })
      return
    }
    this.setData({ paymentBusy: true, errorText: '' })
    try {
      const result = await paymentApi.callPayment('switch', this.data.context.token)
      if (result.status !== 'other_available') throw new Error('PAYMENT_STATE_UNCERTAIN')
      this._paymentCheck = null
      this.setData({ paymentChannel: 'other', paymentStatus: 'not_started' })
      this.queueDraftSave()
    } catch {
      this.setData({ errorText: this.data.paymentCopy.switchError })
    } finally { this.setData({ paymentBusy: false }) }
  },

  chooseWechatPayment() {
    if (!nativePaymentEnabled || this.data.paymentBusy) return
    if (this.data.publicEntry && this._previousProof) {
      this.setData({ errorText: this.data.entry.savedProof })
      return
    }
    this.setData({ paymentChannel: 'wechat', errorText: '' })
    this.queueDraftSave()
    this.refreshPaymentStatus()
  },

  async replacePoliceCode() {
    if (!this.data.policeRetry || this.data.submitting) return
    const passport = this.data.documentType === 'passport'
    const key = passport
      ? (!this.data.passportPhoto && !this.data.visaOrEntryPhoto ? 'foreignDocuments' : '')
      : validateSelfCheckinStep(3, 'mainland_id', { form: this.data.form })
    if (key) return this.setData({ errorText: this.validationMessage(key) })
    this.setData({ submitting: true, errorText: '' })
    try {
      if (this.data.documentCorrection) {
        const args = { p_id: this.data.applicationId, p_code: null, p_confirmed: false, p_passport: null, p_entry: null }
        if (passport) {
          if (this.data.passportPhoto) args.p_passport = await this.uploadIfNeeded('passportPath', 'passport', this._recordId, this.data.passportPhoto)
          if (this.data.visaOrEntryPhoto) args.p_entry = await this.uploadIfNeeded('visaOrEntryPath', 'visa-or-entry', this._recordId, this.data.visaOrEntryPhoto)
        } else {
          args.p_code = this.data.form.police_code
          args.p_confirmed = true
        }
        await session.request('/rest/v1/rpc/checkin_v1_replace_documents', args)
      } else {
        await session.request('/rest/v1/rpc/checkin_replace_police_code', {
          p_id: this.data.applicationId, p_code: this.data.form.police_code, p_confirmed: true,
        })
      }
      if (this.data.publicEntry) progress.update({ applicationId: this.data.applicationId, status: 'submitted' })
      this.setData({ screen: 'submitted', policeRetry: false })
    } catch {
      this.setData({ errorText: this.data.text.submitError })
    } finally { this.setData({ submitting: false }) }
  },

  async submitCheckin() {
    if (this._submitActive || this.data.submitting || this.data.screen === 'submitted') return
    this._submitActive = true
    try {
      const templates = this.data.publicEntry ? this.data.templates || {} : {}
      const events = ['ready', 'returned'].filter(event => templates[event] && !this.data[event + 'Subscribed'])
      const authorization = session.authorization([...new Set(events.map(event => templates[event]))]).catch(() => ({}))
      await this.performSubmit()
      if (this.data.screen === 'submitted') {
        const accepted = await authorization
        await Promise.allSettled(events.filter(event => accepted[templates[event]] === 'accept').map(async event => {
          await session.application('subscribe', { applicationId: this.data.applicationId, event, templateId: templates[event], accepted: true })
          this.setData({ [event + 'Subscribed']: true })
        }))
      }
    } finally { this._submitActive = false }
  },

  async performSubmit() {
    if (this.data.submissionUncertain) {
      const context = await this.loadContext(true)
      if (context && context.signature_record_id && context.status !== 'need_more_info') return
      this.setData({ submissionUncertain: false, errorText: '' })
    }
    if (this.data.paymentChannel === 'wechat' && !this.data.testMode) await this.refreshPaymentStatus()
    for (let step = 0; step <= 4; step += 1) {
      const key = validateSelfCheckinStep(step, this.data.documentType, this.currentState())
      if (key) {
        if (step === 2 && this.data.rulesFinalConfirmed) this._restoreSignaturePath = this.data.signatureLocalPath
        this.setData({ step, errorText: this.validationMessage(key), ...(step === 3 && key === 'documentType' ? { docTypeConfirmed: false } : {}) }, () => {
          if (step === 2 && this.data.rulesFinalConfirmed) this.initSignatureCanvas()
        })
        if (step === 1) this.startRuleTimer()
        return
      }
    }

    if (testModeConfig.enabled) {
      this.setData({ screen: 'submitted', errorText: '', submissionUncertain: false })
      return
    }

    this.setData({ submitting: true, errorText: '' })
    try {
      const id = this.data.context.id
      let signaturePath = this._uploaded.signaturePath || ''
      if (!signaturePath) {
        const signatureFile = this.data.signatureLocalPath || await this.canvasToTempFile()
        signaturePath = await this.uploadIfNeeded('signaturePath', 'signature', id, signatureFile)
      }
      let passportPath
      let visaOrEntryPath
      if (this.data.documentType === 'passport') {
        passportPath = await this.uploadIfNeeded('passportPath', 'passport', id, this.data.passportPhoto)
        visaOrEntryPath = await this.uploadIfNeeded('visaOrEntryPath', 'visa-or-entry', id, this.data.visaOrEntryPhoto)
      }
      if (this.data.paymentChannel === 'wechat') {
        await this.refreshPaymentStatus()
        if (this.data.paymentStatus !== 'paid') throw new Error('PAYMENT_NOT_CONFIRMED')
      }
      const depositProofPath = this.data.paymentChannel === 'wechat' ? null : await this.uploadIfNeeded('depositProofPath', 'deposit', id, this.data.depositProofPhoto)
      const state = {
        ...this.currentState(),
        signaturePath,
        passportPath,
        visaOrEntryPath,
        depositProofPath,
      }
      const payload = buildSelfCheckinPayload(state, this.data.locale, this.data.context.phone_last4)
      const result = await selfCheckinApi.submitGuest(this.data.context.token, payload)
      this.setData({ screen: 'submitted', submitting: false, submissionUncertain: false,
        context: { ...this.data.context, signature_record_id: result.signature_record_id || this.data.context.signature_record_id },
        })
      if (this.data.publicEntry) progress.update({ applicationId: this.data.applicationId, status: 'submitted' })
      selfCheckinDrafts.removeDraft(id)
      if (!this.data.publicEntry) stayTicket.remember(this.data.context.token)
    } catch (error) {
      const uncertain = error instanceof SelfCheckinApiError && ['network', 'timeout'].includes(error.kind)
      const limited = error instanceof SelfCheckinApiError && error.kind === 'limited'
      this.setData({ submitting: false, submissionUncertain: uncertain, errorText: limited ? this.data.text.submitLimited : this.data.text.submitError })
      if (uncertain) {
        const context = await this.loadContext(true)
        if (context && context.signature_record_id && context.status !== 'need_more_info') return
        this.setData({ submissionUncertain: true, errorText: this.data.text.submitError })
      }
    }
  },

}))
