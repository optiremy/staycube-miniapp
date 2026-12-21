const labels = {
  'zh-CN': ['自助入住', '待登记', '待审核'],
  'en-US': ['Self check-in', 'Registration pending', 'Under review'],
  'de-DE': ['Self-Check-in', 'Anmeldung ausstehend', 'In Prüfung'],
  'fr-FR': ['Arrivée autonome', 'Enregistrement à compléter', 'En cours de vérification'],
  'es-ES': ['Auto check-in', 'Registro pendiente', 'En revisión'],
  'it-IT': ['Check-in autonomo', 'Registrazione da completare', 'In verifica'],
  'ja-JP': ['セルフチェックイン', '登録待ち', '確認待ち'],
  'ko-KR': ['셀프 체크인', '등록 대기', '검토 대기'],
}

module.exports = function buildCheckinTicket(state, locale, entry) {
  if (!state) return null
  const [detail, pending, review] = labels[locale] || labels['zh-CN']
  const title = {
    draft: state.started ? pending : null,
    police_retry: pending,
    passport_retry: pending,
    no_booking: entry.noBooking,
    submitted: state.reviewed ? entry.preparing : review,
    ready: entry.guide,
  }[state.status]
  if (!title) return null
  const page = state.status === 'ready' ? '/guide/index/index' : '/pages/index/index'
  return { title, detail, path: page + '?applicationId=' + encodeURIComponent(state.applicationId) }
}
