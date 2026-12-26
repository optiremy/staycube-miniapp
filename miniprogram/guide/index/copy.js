const actions = {
  'zh-CN': ['我已到达旅宿大门','我已成功进入旅宿','我已换好拖鞋','我已领取房卡','我已进入房间','我已找到房间及床位','我已找到房间','返回上一步','再看房间路线','从头查看指引','临时密码已停用，请使用房卡或联系前台。','↑ 上滑查看下方图片','重要须知'],
  'en-US': ['I’m at the entrance','I’m inside','I changed slippers','I have my card','I’m in my room','I found my room and bed','I found my room','Back','Room directions','Start again','Use your room card to open the door.','↑ Scroll for the photo','Important reminders'],
  'de-DE': ['Ich bin am Eingang','Ich bin drinnen','Hausschuhe gewechselt','Karte abgeholt','Ich bin im Zimmer','Zimmer und Bett gefunden','Zimmer gefunden','Zurück','Weg zum Zimmer','Von vorn beginnen','Öffnen Sie die Tür mit Ihrer Zimmerkarte.','↑ Nach oben wischen fürs Foto','Wichtige Hinweise'],
  'fr-FR': ['Je suis à l’entrée','Je suis à l’intérieur','J’ai mis mes chaussons','J’ai ma carte','Je suis dans ma chambre','J’ai trouvé ma chambre et mon lit','J’ai trouvé ma chambre','Retour','Itinéraire de la chambre','Revoir depuis le début','Utilisez votre carte pour ouvrir la porte.','↑ Faites défiler pour voir la photo','Rappels importants'],
  'es-ES': ['Estoy en la entrada','Ya entré','Me cambié las zapatillas','Tengo la tarjeta','Estoy en mi habitación','Ya encontré mi habitación y mi cama','Ya encontré mi habitación','Atrás','Ruta a la habitación','Volver al principio','Abre la puerta con tu tarjeta.','↑ Desliza para ver la foto','Avisos importantes'],
  'it-IT': ['Sono all’ingresso','Sono entrato','Ho cambiato le ciabatte','Ho la tessera','Sono in camera','Ho trovato la camera e il letto','Ho trovato la camera','Indietro','Percorso per la camera','Torna all’inizio','Usa la tessera per aprire la porta.','↑ Scorri per vedere la foto','Avvisi importanti'],
  'ja-JP': ['入口に着きました','入館しました','履き替えました','カードを受け取りました','部屋に入りました','部屋とベッドが見つかりました','部屋が見つかりました','前の手順へ','部屋への行き方','最初から見る','カードキーでドアを開けてください。','↑ スクロールして写真を表示','大切なお知らせ'],
  'ko-KR': ['입구에 도착했어요','입장했어요','슬리퍼로 갈아 신었어요','카드를 받았어요','객실에 들어왔어요','객실과 침대를 찾았어요','객실을 찾았어요','이전 단계','객실 안내 다시 보기','처음부터 보기','객실 카드로 문을 열어 주세요.','↑ 사진을 보려면 스크롤하세요','중요 안내'],
}

const progress = {
  'zh-CN': ['抵达','开门','拖鞋','领卡','房间','房床'],
  'en-US': ['Arrive','Door','Slippers','Card','Room','Bed'],
  'de-DE': ['Anreise','Tür','Schuhe','Karte','Zimmer','Bett'],
  'fr-FR': ['Arrivée','Porte','Chaussons','Carte','Chambre','Lit'],
  'es-ES': ['Llegada','Puerta','Calzado','Tarjeta','Cuarto','Cama'],
  'it-IT': ['Arrivo','Porta','Ciabatte','Tessera','Camera','Letto'],
  'ja-JP': ['到着','入館','履替','カード','部屋','寝床'],
  'ko-KR': ['도착','입장','슬리퍼','카드','객실','침대'],
}

module.exports = locale => {
  const [arrived, entered, changed, collected, roomReached, foundBed, foundRoom, back, routeAgain, restart, useCard, scroll, reminders] =
    actions[locale] || actions['zh-CN']
  const next = ({'zh-CN':'下一步','de-DE':'Weiter','fr-FR':'Suivant','es-ES':'Siguiente','it-IT':'Avanti','ja-JP':'次へ','ko-KR':'다음'})[locale] || 'Next'
  const preview = ({
    'zh-CN':'可随时点击下方步骤，反复查看指引。',
    'de-DE':'Tippen Sie auf einen Schritt, um ihn erneut zu lesen.',
    'fr-FR':'Touchez une étape pour la revoir.',
    'es-ES':'Toca un paso para volver a verlo.',
    'it-IT':'Tocca un passaggio per rivederlo.',
    'ja-JP':'各ステップをタップすると何度でも確認できます。',
    'ko-KR':'각 단계를 눌러 언제든 다시 볼 수 있어요.'
  })[locale] || 'Tap any step to view it again.'
  return { next, preview,progress: progress[locale] || progress['zh-CN'], stepActions: [arrived, entered, changed, collected, roomReached, foundBed], foundRoom, back, routeAgain, restart, useCard, scroll, reminders }
}
