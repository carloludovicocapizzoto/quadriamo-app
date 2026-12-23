// Notifiche push di Quadriamo (caricato dal service worker dell'app). Il nome del file cambia quando cambia il protocollo:
// una versione precedente rimasta nella memoria del browser non deve essere importata.
// Ogni notifica porta l'account a cui è destinata (`u`, deciso dal server con l'accesso verificato). Si mostra solo se è
// l'account collegato adesso su questo telefono: lo dice "quadriamo.push" (IndexedDB), scritto e tolto da src/beta/push.ts.
// Mai importi dal server: li aggiunge il telefono, leggendo solo l'archivio di quell'account (`prefix`).
var MORNING = {
  it: ['Oggi puoi spendere', 'Apri Quadriamo per vedere quanto puoi spendere oggi.'],
  en: ['Today you can spend', 'Open Quadriamo to see how much you can spend today.'],
  fr: ['Aujourd’hui vous pouvez dépenser', 'Ouvrez Quadriamo pour voir combien vous pouvez dépenser aujourd’hui.'],
  es: ['Hoy puedes gastar', 'Abre Quadriamo para ver cuánto puedes gastar hoy.'],
}

// promemoria "a sorpresa": testi a caso; {n} = giorni di slancio
var NUDGE = {
  it: {
    streak: [['Non perdere lo slancio', '{n} giorni di fila: segna le spese di oggi in 10 secondi.'],
             ['Il tuo slancio ti aspetta', 'Sei a {n} giorni. Basta segnare una spesa.']],
    plain: [['Com’è andata oggi?', 'Segna le spese di oggi: bastano pochi secondi.'],
            ['Un attimo per Quadriamo', 'Le spese di oggi sono già dentro?'],
            ['Il caffè conta', 'Anche le piccole spese fanno il mese. Segnale adesso, finché te le ricordi.'],
            ['Tutto sotto controllo?', 'Aggiorna Quadriamo e guarda quanto ti resta per oggi.']],
    late: [['A mezzanotte si chiude la giornata', 'Segna le spese di oggi prima che finisca la giornata.'],
           ['Lo slancio scade a mezzanotte', '{n} giorni di fila: basta una spesa per tenerli.']],
    safe: ['Slancio al sicuro', '{n} giorni di fila. Continua così.'],
  },
  en: {
    streak: [['Keep your streak alive', '{n} days in a row: log today’s spending in 10 seconds.'],
             ['Your streak is waiting', 'You’re on {n} days. One entry is enough.']],
    plain: [['How did today go?', 'Log today’s spending: it only takes a few seconds.'],
            ['A moment for Quadriamo', 'Is today’s spending in?'],
            ['The coffee counts', 'Small expenses add up. Log them now, while you remember.'],
            ['All under control?', 'Update Quadriamo and see what’s left for today.']],
    late: [['The day closes at midnight', 'Log today’s spending before the day ends.'],
           ['Your streak ends at midnight', '{n} days in a row: one entry keeps them.']],
    safe: ['Streak safe', '{n} days in a row. Keep it up.'],
  },
  fr: {
    streak: [['Ne perdez pas votre série', '{n} jours d’affilée : notez les dépenses du jour en 10 secondes.'],
             ['Votre série vous attend', 'Vous en êtes à {n} jours. Une dépense suffit.']],
    plain: [['Comment s’est passée la journée ?', 'Notez vos dépenses du jour : quelques secondes suffisent.'],
            ['Un instant pour Quadriamo', 'Les dépenses du jour sont-elles notées ?'],
            ['Le café compte', 'Les petites dépenses font le mois. Notez-les maintenant.'],
            ['Tout est sous contrôle ?', 'Mettez Quadriamo à jour et voyez ce qu’il reste pour aujourd’hui.']],
    late: [['La journée se termine à minuit', 'Notez les dépenses du jour avant la fin de la journée.'],
           ['Votre série s’arrête à minuit', '{n} jours d’affilée : une dépense suffit pour la garder.']],
    safe: ['Série en sécurité', '{n} jours d’affilée. Continuez comme ça.'],
  },
  es: {
    streak: [['No pierdas tu racha', '{n} días seguidos: anota los gastos de hoy en 10 segundos.'],
             ['Tu racha te espera', 'Llevas {n} días. Basta un movimiento.']],
    plain: [['¿Qué tal ha ido hoy?', 'Anota los gastos de hoy: solo unos segundos.'],
            ['Un momento para Quadriamo', '¿Ya están los gastos de hoy?'],
            ['El café cuenta', 'Los pequeños gastos hacen el mes. Anótalos ahora que te acuerdas.'],
            ['¿Todo bajo control?', 'Actualiza Quadriamo y mira cuánto te queda para hoy.']],
    late: [['El día se cierra a medianoche', 'Anota los gastos de hoy antes de que acabe el día.'],
           ['Tu racha termina a medianoche', '{n} días seguidos: basta un movimiento para mantenerla.']],
    safe: ['Racha a salvo', '{n} días seguidos. Sigue así.'],
  },
}

function isoToday() {
  var d = new Date()
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0')
}

// ---------- archivio del telefono ----------
function withStore(mode, fn) {
  return new Promise(function (resolve) {
    try {
      var req = indexedDB.open('keyval-store')
      req.onupgradeneeded = function () { req.result.createObjectStore('keyval') }
      req.onerror = function () { resolve(null) }
      req.onsuccess = function () {
        try {
          var tx = req.result.transaction('keyval', mode)
          fn(tx.objectStore('keyval'), resolve)
          tx.onerror = function () { resolve(null) }
        } catch { resolve(null) }
      }
    } catch { resolve(null) }
  })
}
function readKey(key) {
  return withStore('readonly', function (store, done) {
    var get = store.get(key)
    get.onsuccess = function () { done(get.result || null) }
    get.onerror = function () { done(null) }
  })
}
/** L'account collegato, se è proprio il destinatario; altrimenti null. */
function ownerOf(u) {
  if (typeof u !== 'string' || !u) return Promise.resolve(null)
  return readKey('quadriamo.push').then(function (o) { return o && o.owner === u && typeof o.prefix === 'string' ? o : null })
}

// centro notifiche: ogni notifica mostrata resta sul telefono, nell'archivio del suo account (al massimo 100).
// Solo il service worker scrive qui; letta, importante, archiviata ed eliminata le segna l'app a parte (src/beta/inbox.ts)
var INBOX_MAX = 100
var inboxQueue = Promise.resolve()
function updateInbox(prefix, change) {
  inboxQueue = inboxQueue.then(function () {
    return withStore('readwrite', function (store, done) {
      var key = prefix + 'quadriamo.inbox', get = store.get(key)
      get.onsuccess = function () {
        store.put(change(Array.isArray(get.result) ? get.result : []).slice(0, INBOX_MAX), key).onsuccess = function () { done(true) }
      }
      get.onerror = function () { done(null) }
    })
  })
  return inboxQueue
}

// ---------- testi ----------
function nudgeNotification(prefix, lang, late) {
  return readKey(prefix + 'quadriamo.morning').then(function (s) {
    var w = NUDGE[(s && s.lang) || lang] || NUDGE.en
    var n = (s && s.streak) || 0
    var pick = function (list) { return list[Math.floor(Math.random() * list.length)] }
    // aggiornato oggi ma il server non lo sapeva ancora (es. offline): solo un complimento.
    // L'ultimo della sera dice che a mezzanotte la giornata (e lo slancio) si chiude
    var t = s && s.lastActive === isoToday() ? w.safe : late ? w.late[n > 0 ? 1 : 0] : n > 0 ? pick(w.streak) : pick(w.plain)
    return { title: t[0], body: t[1].replace('{n}', String(n)) }
  })
}

function morningNotification(prefix, lang) {
  return readKey(prefix + 'quadriamo.morning').then(function (s) {
    var words = MORNING[(s && s.lang) || lang] || MORNING.en
    var iso = isoToday()
    if (!s || !s.items || !s.items.length || !s.end || iso > s.end) return { title: words[0], body: words[1] }
    var days = Math.round((Date.parse(s.end + 'T00:00:00Z') - Date.parse(iso + 'T00:00:00Z')) / 864e5) + 1
    var fmt = new Intl.NumberFormat(s.lang, { style: 'currency', currency: s.currency })
    var body = s.items.map(function (x) { return x.name + ' ' + fmt.format(Math.max(0, x.free) / Math.max(1, days)) }).join(' · ')
    return { title: words[0], body: body }
  })
}

// promemoria del calendario: il server manda solo i nomi e il giorno; l'importo lo aggiunge il telefono (src/beta/reminders.ts)
var REMIND = {
  it: { today: 'Oggi', tomorrow: 'Domani', inDays: 'Tra {n} giorni', late: 'Ancora da fare', many: '{n} scadenze' },
  en: { today: 'Today', tomorrow: 'Tomorrow', inDays: 'In {n} days', late: 'Still to do', many: '{n} payments due' },
  fr: { today: 'Aujourd’hui', tomorrow: 'Demain', inDays: 'Dans {n} jours', late: 'Encore à faire', many: '{n} échéances' },
  es: { today: 'Hoy', tomorrow: 'Mañana', inDays: 'En {n} días', late: 'Aún por hacer', many: '{n} vencimientos' },
}
function reminderNotification(prefix, data) {
  return readKey(prefix + 'quadriamo.reminders').then(function (s) {
    var lang = (s && s.lang) || data.lang || 'en'
    var w = REMIND[lang] || REMIND.en
    var titles = data.titles || []
    var n = Math.round((Date.parse(data.day + 'T00:00:00Z') - Date.parse(isoToday() + 'T00:00:00Z')) / 864e5)
    var when = n < 0 ? w.late : n === 0 ? w.today : n === 1 ? w.tomorrow : w.inDays.replace('{n}', String(n))
    var fmt = s && s.currency ? new Intl.NumberFormat(lang, { style: 'currency', currency: s.currency }) : null
    var withAmount = function (t) { var a = s && s.amounts && s.amounts[t]; return fmt && a != null ? t + ' ' + fmt.format(a) : t }
    var date = new Intl.DateTimeFormat(lang, { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(data.day + 'T00:00:00Z'))
    if (titles.length === 1) {
      var a = s && s.amounts && s.amounts[titles[0]]
      return { title: when + ': ' + titles[0], body: (fmt && a != null ? fmt.format(a) + ' · ' : '') + date }
    }
    return { title: when + ': ' + w.many.replace('{n}', String(titles.length)), body: titles.map(withAmount).join(' · ') }
  })
}

// ---------- arrivo e tocco ----------
self.addEventListener('push', function (event) {
  var data = {}
  try { data = (event.data && event.data.json()) || {} } catch { data = {} }
  event.waitUntil(ownerOf(data.u).then(function (owner) {
    if (!owner) return
    var prefix = owner.prefix
    var ready = data.kind === 'morning' ? morningNotification(prefix, data.lang)
      : data.kind === 'nudge' ? nudgeNotification(prefix, data.lang, !!data.late)
      : data.kind === 'reminder' ? reminderNotification(prefix, data)
      : Promise.resolve({ title: data.title, body: data.body })
    var id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6)
    return ready.then(function (n) {
      var title = n.title || 'Quadriamo', url = data.url || './app/?feedback=1'
      return self.registration.showNotification(title, {
        body: n.body || '', icon: 'icons/icon-192.png', badge: 'icons/icon-64.png',
        tag: data.kind === 'reminder' ? 'reminder-' + data.day + '-' + (data.titles || []).join('|') : data.kind || 'quadriamo',
        data: { url: url, id: id, u: data.u },
      }).then(function () { return ownerOf(data.u) }).then(function (still) {
        // l'account è cambiato proprio adesso: la notifica si ritira
        if (!still) return self.registration.getNotifications().then(function (list) {
          list.forEach(function (x) { if (x.data && x.data.u === data.u) x.close() })
        })
        return updateInbox(prefix, function (list) {
          return [{ id: id, at: new Date().toISOString(), kind: data.kind || 'message', title: title, body: n.body || '', url: url, day: data.day || null }].concat(list)
        }).then(function () { return self.clients.matchAll({ type: 'window' }) })
          // l'app aperta aggiorna subito il centro notifiche
          .then(function (list) { list.forEach(function (c) { c.postMessage({ type: 'inbox' }) }) })
      })
    })
  }))
})

self.addEventListener('notificationclick', function (event) {
  event.notification.close()
  var data = event.notification.data || {}
  event.waitUntil(ownerOf(data.u).then(function (owner) {
    var url = './app/'
    // solo per il proprietario e solo dentro l'app: una notifica vecchia o di altri apre l'ingresso generico
    try { if (owner && new URL(data.url, self.registration.scope).href.indexOf(self.registration.scope) === 0) url = data.url } catch { /* indirizzo non valido */ }
    // aperta dalla notifica: nel centro notifiche risulta già letta
    var opened = owner && data.id ? updateInbox(owner.prefix, function (list) { return list.map(function (x) { return x.id === data.id ? Object.assign({}, x, { opened: true }) : x }) }) : null
    return Promise.all([opened, self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
      for (var i = 0; i < list.length; i++) {
        if ('focus' in list[i]) { list[i].navigate(url); return list[i].focus() }
      }
      return self.clients.openWindow(url)
    })])
  }))
})
