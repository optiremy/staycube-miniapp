// 与原登记表共用八种语言。指引内容沿用已确认的中文版本。
const messages = {
  'zh-CN': ['查看入住指引', '申请已收到，请等待前台审核', '订阅待登记提醒（可选）', '订阅指引就绪通知（可选）', '已订阅', '未订阅，可继续办理', '微信身份验证或申请加载失败', '重试', '返回首页', '填写实际入住人姓名', '刷新入住票和员工身份', '刷新审核状态'],
  'en-US': ['View check-in guide', 'Submitted. Awaiting staff confirmation.', 'Get a registration reminder (optional)', 'Notify me when the guide is ready (optional)', 'Subscribed', 'You can continue without notifications', 'Unable to verify WeChat or load the application', 'Retry', 'Home', 'Enter the guest’s name', 'Refresh stay and staff details', 'Check status'],
  'de-DE': ['Anreiseanleitung ansehen', 'Antrag eingereicht. Die Bestätigung steht noch aus.', 'An die Anmeldung erinnern (optional)', 'Bei verfügbarer Anleitung benachrichtigen (optional)', 'Abonniert', 'Auch ohne Benachrichtigung können Sie fortfahren', 'WeChat-Prüfung oder Laden des Antrags fehlgeschlagen', 'Erneut versuchen', 'Zur Startseite', 'Namen des Gastes eingeben', 'Aufenthalt und Personalstatus aktualisieren', 'Status prüfen'],
  'fr-FR': ['Voir le guide d’arrivée', 'Demande envoyée, en attente de confirmation.', 'Rappel d’enregistrement (facultatif)', 'Me prévenir quand le guide est prêt (facultatif)', 'Abonné', 'Vous pouvez continuer sans notification', 'Échec de la vérification WeChat ou du chargement', 'Réessayer', 'Accueil', 'Nom du voyageur', 'Actualiser le séjour et le statut du personnel', 'Actualiser le statut'],
  'es-ES': ['Ver guía de llegada', 'Solicitud enviada, pendiente de confirmación.', 'Recordatorio de registro (opcional)', 'Avisarme cuando la guía esté lista (opcional)', 'Suscripción activa', 'Puede continuar sin avisos', 'Error al verificar WeChat o cargar la solicitud', 'Reintentar', 'Inicio', 'Nombre del huésped', 'Actualizar estancia y perfil de personal', 'Consultar estado'],
  'it-IT': ['Guida al check-in', 'Richiesta inviata, in attesa di conferma.', 'Promemoria registrazione (facoltativo)', 'Avvisami quando la guida è pronta (facoltativo)', 'Iscrizione attiva', 'Puoi continuare senza notifiche', 'Verifica WeChat o caricamento non riuscito', 'Riprova', 'Home', 'Nome dell’ospite', 'Aggiorna soggiorno e ruolo del personale', 'Verifica stato'],
  'ja-JP': ['チェックイン案内を見る', '申請済みです。スタッフの確認をお待ちください。', '登録リマインダーを受け取る（任意）', '案内の準備完了通知を受け取る（任意）', '通知設定済み', '通知なしでも続行できます', 'WeChat認証または申請の読み込みに失敗しました', '再試行', 'ホームへ', '宿泊者氏名を入力', '宿泊情報とスタッフ権限を更新', '審査状況を更新'],
  'ko-KR': ['체크인 안내 보기', '신청이 접수되었습니다. 직원 확인을 기다려 주세요.', '등록 알림 받기(선택)', '안내 준비 완료 알림 받기(선택)', '알림 신청 완료', '알림 없이 계속할 수 있습니다', '위챗 인증 또는 신청 조회 실패', '다시 시도', '홈으로', '투숙객 이름 입력', '숙박 및 직원 정보 새로고침', '심사 상태 확인'],
}
const expiry = {
  'zh-CN': '公安登记码生成后 30 分钟内有效，过期请重新办理登记。',
  'en-US': 'The police registration code expires 30 minutes after issue. Register again if it has expired.',
  'de-DE': 'Der Polizeicode gilt ab Ausstellung 30 Minuten. Bitte registrieren Sie sich danach erneut.',
  'fr-FR': 'Le code de police est valable 30 minutes après émission. Passé ce délai, recommencez l’enregistrement.',
  'es-ES': 'El código policial caduca 30 minutos después de emitirse. Si ha caducado, repita el registro.',
  'it-IT': 'Il codice di polizia è valido 30 minuti dal rilascio. Se scaduto, ripeti la registrazione.',
  'ja-JP': '公安登録コードは発行から30分間有効です。期限切れの場合は再度登録してください。',
  'ko-KR': '공안 등록 코드는 발급 후 30분간 유효합니다. 만료되면 다시 등록해 주세요.',
}
const corrections = {
  'zh-CN': ['请修改后重新提交', '已保留上次的押金凭证，无需重复支付。'],
  'en-US': ['Please correct and resubmit', 'Your deposit receipt was saved. No need to pay again.'],
  'de-DE': ['Bitte korrigieren und erneut senden', 'Ihr Beleg ist gespeichert. Bitte nicht erneut zahlen.'],
  'fr-FR': ['Veuillez corriger et renvoyer', 'Votre justificatif est conservé. Ne payez pas à nouveau.'],
  'es-ES': ['Corrige y vuelve a enviar', 'Guardamos tu comprobante. No vuelvas a pagar.'],
  'it-IT': ['Correggi e invia di nuovo', 'La ricevuta è salvata. Non pagare di nuovo.'],
  'ja-JP': ['修正して再提出してください', '前回の保証金の証明書を保存済みです。再度のお支払いは不要です。'],
  'ko-KR': ['수정 후 다시 제출해 주세요', '기존 보증금 영수증이 저장되었습니다. 다시 결제할 필요가 없습니다.'],
}
const invitations = {
  'zh-CN': ['已有入住码？继续登记', '自助申请暂未开放。如有六位入住码，请在下方继续登记。没有入住码请联系前台。', '输入原六位入住码'],
  'en-US': ['Continue with a code', 'New applications are closed. Use your invitation code or contact reception.', 'Original 6-digit check-in code'],
  'de-DE': ['Mit Code fortfahren', 'Neue Anträge sind geschlossen. Code eingeben oder Rezeption kontaktieren.', '6-stelliger Check-in-Code'],
  'fr-FR': ['Continuer avec un code', 'Demandes fermées. Entrez votre code ou contactez la réception.', 'Code à 6 chiffres'],
  'es-ES': ['Continuar con código', 'Solicitudes cerradas. Usa tu código o contacta con recepción.', 'Código de 6 dígitos'],
  'it-IT': ['Continua con il codice', 'Richieste chiuse. Usa il codice o contatta la reception.', 'Codice di 6 cifre'],
  'ja-JP': ['コードで登録を続ける', '新規受付は停止中です。コードを入力するか、フロントにご連絡ください。', '元の6桁のチェックインコード'],
  'ko-KR': ['코드로 계속하기', '신규 신청이 마감되었습니다. 코드를 입력하거나 프런트에 문의하세요.', '기존 6자리 체크인 코드'],
}
const abandonment = {
  'zh-CN': ['放弃申请','放弃后将清除本次填写的信息，不影响住宿订单。确定放弃吗？','未能确认放弃。请刷新查看进度。如已提交或涉及押金，请联系前台处理。'],
  'en-US': ['Discard application','Discard your draft? Your booking stays unchanged.','Could not confirm. Refresh the status. For submitted applications or deposits, contact reception.'],
  'fr-FR': ['Abandonner','Effacer le brouillon ? La réservation reste inchangée.','Actualisez le statut. Pour une demande envoyée ou une caution, contactez la réception.'],
  'de-DE': ['Verwerfen','Entwurf löschen? Ihre Buchung bleibt bestehen.','Bitte Status aktualisieren. Bei eingereichtem Antrag oder Kaution die Rezeption kontaktieren.'],
  'es-ES': ['Descartar','¿Borrar el borrador? Tu reserva no cambiará.','Actualiza el estado. Si ya enviaste la solicitud o hay un depósito, contacta con recepción.'],
  'it-IT': ['Elimina bozza','Eliminare la bozza? La prenotazione non cambia.','Aggiorna lo stato. Per richieste inviate o cauzioni, contatta la reception.'],
  'ja-JP': ['申請を破棄','下書きを破棄しますか？宿泊予約に影響はありません。','状態を更新してください。提出済みの場合や保証金についてはフロントへご連絡ください。'],
  'ko-KR': ['신청 포기','작성 내용을 삭제할까요? 숙박 예약은 유지됩니다.','상태를 새로고침하세요. 제출한 신청이나 보증금은 프런트에 문의하세요.'],
}
const qualification = {
  'zh-CN': ['计划入住日期', '开始申请', '请在入住当日进行申请。', '请选择正确的入住日期。', '自助入住申请将于今日 11:00 开放。', '今日自助入住申请已截止，请联系你的预订平台。', '前台正在准备入住指引', '你的入住指引已准备好', '本次入住指引已失效', '未找到有效预订', '请核实订单或联系你的预订平台。'],
  'en-US': ['Planned arrival date', 'Start application', 'Apply on the day of your arrival.', 'Select the correct arrival date.', 'Self check-in applications open today at 11:00.', 'Applications are closed for today. Contact your booking platform.', 'Our staff are preparing your check-in details.', 'Your check-in guide is ready', 'This check-in guide has expired', 'No valid booking found', 'Check your booking or contact your booking platform.'],
  'de-DE': ['Geplantes Anreisedatum', 'Antrag starten', 'Bitte stellen Sie den Antrag am Anreisetag.', 'Bitte wählen Sie das richtige Anreisedatum.', 'Anträge für den Self-Check-in sind heute ab 11:00 Uhr möglich.', 'Heute sind keine Anträge mehr möglich. Bitte wenden Sie sich an Ihre Buchungsplattform.', 'Das Team bereitet Ihre Anreiseinformationen vor.', 'Ihre Anreiseanleitung ist bereit', 'Diese Anreiseanleitung ist abgelaufen', 'Keine gültige Buchung gefunden', 'Prüfen Sie Ihre Buchung oder wenden Sie sich an Ihre Buchungsplattform.'],
  'fr-FR': ['Date d’arrivée prévue', 'Commencer', 'Faites votre demande le jour de votre arrivée.', 'Sélectionnez la bonne date d’arrivée.', 'Les demandes ouvrent aujourd’hui à 11 h.', 'Les demandes sont closes pour aujourd’hui. Contactez votre plateforme de réservation.', 'Notre équipe prépare vos informations d’arrivée.', 'Votre guide d’arrivée est prêt', 'Ce guide d’arrivée a expiré', 'Aucune réservation valide trouvée', 'Vérifiez votre réservation ou contactez votre plateforme.'],
  'es-ES': ['Fecha prevista de llegada', 'Iniciar solicitud', 'Haz la solicitud el día de tu llegada.', 'Selecciona la fecha de llegada correcta.', 'Las solicitudes abren hoy a las 11:00.', 'Las solicitudes de hoy han cerrado. Contacta con tu plataforma de reservas.', 'El personal está preparando tu llegada.', 'Tu guía de llegada está lista', 'Esta guía de llegada ha caducado', 'No se encontró una reserva válida', 'Revisa tu reserva o contacta con tu plataforma.'],
  'it-IT': ['Data di arrivo prevista', 'Inizia la richiesta', 'Invia la richiesta il giorno dell’arrivo.', 'Seleziona la data di arrivo corretta.', 'Le richieste aprono oggi alle 11:00.', 'Le richieste di oggi sono chiuse. Contatta la tua piattaforma di prenotazione.', 'Lo staff sta preparando le informazioni per il tuo arrivo.', 'La guida al check-in è pronta', 'Questa guida al check-in è scaduta', 'Nessuna prenotazione valida', 'Verifica la prenotazione o contatta la tua piattaforma.'],
  'ja-JP': ['チェックイン予定日', '申請を開始', 'チェックイン当日に申請してください。', '正しいチェックイン日を選択してください。', '本日の受付は11:00からです。', '本日の受付は終了しました。予約サイトへお問い合わせください。', 'スタッフがチェックイン情報を準備しています。', 'チェックイン案内の準備ができました', 'チェックイン案内の有効期限が切れました', '有効な予約が見つかりません', '予約内容を確認するか、予約サイトへお問い合わせください。'],
  'ko-KR': ['체크인 예정일', '신청 시작', '체크인 당일에 신청해 주세요.', '올바른 체크인 날짜를 선택해 주세요.', '오늘 셀프 체크인 신청은 11:00부터 가능합니다.', '오늘 신청이 마감되었습니다. 예약 플랫폼에 문의해 주세요.', '직원이 체크인 정보를 준비하고 있습니다.', '체크인 안내가 준비되었습니다', '이 체크인 안내가 만료되었습니다', '유효한 예약이 없습니다', '예약을 확인하거나 예약 플랫폼에 문의해 주세요.'],
}
module.exports = locale => {
  const [abandon, abandonPrompt, abandonError] = abandonment[locale] || abandonment['en-US']
  const [returned, savedProof] = corrections[locale] || corrections['zh-CN']
  const [guide, submitted, pending, ready, subscribed, declined, error, retry, home, name, refresh, checkStatus] = messages[locale] || messages['zh-CN']
  const [invite, closed, digits] = invitations[locale] || invitations["en-US"]
  const [arrivalDate, start, future, past, early, late, preparing, guideReady, guideExpired, noBooking, checkBooking] = qualification[locale] || qualification['en-US']
  const anotherStay = {
    'zh-CN': '办理另一笔入住', 'en-US': 'Check in for another stay', 'de-DE': 'Weiteren Aufenthalt anmelden',
    'fr-FR': 'Enregistrer un autre séjour', 'es-ES': 'Registrar otra estancia', 'it-IT': 'Registra un altro soggiorno',
    'ja-JP': '別の宿泊を登録', 'ko-KR': '다른 숙박 등록',
  }[locale] || 'Check in for another stay'
  const copyLate = { 'zh-CN':'复制申请编号，发给前台核准', 'de-DE':'Anfragenummer für die Rezeption kopieren', 'fr-FR':'Copier le numéro pour la réception', 'es-ES':'Copiar número para recepción', 'it-IT':'Copia numero per la reception', 'ja-JP':'申請番号をコピーしてフロントへ送信', 'ko-KR':'프런트에 보낼 신청 번호 복사' }[locale] || 'Copy request ID for reception'
  const separateStay = locale==='zh-CN' ? '仅限另一笔独立预订。原申请会保留，请勿重复办理同一笔入住。' : 'Only for a separate booking. Your existing request will be kept.'
  return { separateStay, copyLate, anotherStay, arrivalDate, start, preparing, guideReady, guideExpired, noBooking, checkBooking,
    eligibility: { ARRIVAL_FUTURE: future, ARRIVAL_PAST: past, ARRIVAL_INVALID: past, ENTRY_NOT_STARTED: early, ENTRY_ENDED: late },
    abandon, abandonPrompt, abandonError, invite, closed, digits, returned, savedProof, policeExpiry: expiry[locale], guide, submitted, pending, ready, subscribed, declined, error, retry, home, name, refresh, checkStatus }
}
