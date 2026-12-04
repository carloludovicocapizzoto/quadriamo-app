// Dati di esempio: quattro mesi di uno studente lavoratore che vive da solo a Parigi (part-time in una caffetteria,
// un aiuto dei genitori e uno per l'affitto, monolocale, abbonamenti, qualche viaggio pagato con i risparmi, un piccolo
// piano di accumulo in ETF e un conto deposito), nella lingua dell'app. Servono a capire l'app in un minuto: nessun dato reale.
import { addDays, applyPersona, defaultSettings, emptyInvestments, makeDate, monthOf, parseDate, prevMonth, SAVINGS, type Investments, type Recurring, type Transaction } from './engine'
import type { AppData } from './store/state'

type Lang = 'it' | 'en' | 'fr' | 'es'
const VARIABLE = new Set(['groceries', 'eatingOut', 'transport', 'funShopping', 'university', 'health'])

// testi per lingua: [chiave] -> descrizione
const TEXT: Record<Lang, Record<string, string>> = {
  it: {
    salary: 'Stipendio part-time (caffetteria)', parents: 'Aiuto dei genitori', caf: "Aiuto per l'affitto (CAF)",
    rent: 'Affitto del monolocale', pass: 'Abbonamento Navigo', phone: 'Telefono', internet: 'Internet di casa', insurance: 'Assicurazione casa',
    netflix: 'Netflix', music: 'Spotify Student', icloud: 'iCloud+', gym: 'Palestra', power: 'Bolletta della luce',
    pac: 'Versamento nel piano ETF', fund: 'Fondo imprevisti',
    monoprix: 'Spesa Monoprix', lidl: 'Spesa Lidl', market: 'Mercato del sabato', bakery: 'Boulangerie', bistro: 'Cena al bistrot',
    bar: 'Aperitivo con i colleghi', cinema: 'Cinema', books: "Libri per l'università", clothes: 'Vestiti', pharmacy: 'Farmacia',
    velib: 'Vélib’', museum: 'Museo', gift: 'Regalo di compleanno', coffee: 'Caffè prima di lezione', canteen: 'Pranzo in mensa',
    trainLyon: 'Treno per Lione', flight: 'Volo per Lisbona', hostel: 'Ostello a Lisbona', trainBru: 'Treno per Bruxelles', hotel: 'Hotel a Bruxelles',
    idCard: "Carta d'identità", license: 'Patente', healthCard: 'Tessera sanitaria europea', goal: 'Viaggio in Giappone', laptop: 'Computer nuovo',
  },
  en: {
    salary: 'Part-time pay (café)', parents: 'Help from parents', caf: 'Housing aid (CAF)',
    rent: 'Studio rent', pass: 'Navigo pass', phone: 'Phone', internet: 'Home internet', insurance: 'Home insurance',
    netflix: 'Netflix', music: 'Spotify Student', icloud: 'iCloud+', gym: 'Gym', power: 'Electricity bill',
    pac: 'ETF plan deposit', fund: 'Emergency fund',
    monoprix: 'Groceries (Monoprix)', lidl: 'Groceries (Lidl)', market: 'Saturday market', bakery: 'Bakery', bistro: 'Dinner at the bistro',
    bar: 'Drinks with coworkers', cinema: 'Cinema', books: 'University books', clothes: 'Clothes', pharmacy: 'Pharmacy',
    velib: 'Vélib’ bike', museum: 'Museum', gift: 'Birthday present', coffee: 'Coffee before class', canteen: 'Canteen lunch',
    trainLyon: 'Train to Lyon', flight: 'Flight to Lisbon', hostel: 'Hostel in Lisbon', trainBru: 'Train to Brussels', hotel: 'Hotel in Brussels',
    idCard: 'ID card', license: 'Driving licence', healthCard: 'European health card', goal: 'Trip to Japan', laptop: 'New laptop',
  },
  fr: {
    salary: 'Salaire temps partiel (café)', parents: 'Aide des parents', caf: 'Aide au logement (CAF)',
    rent: 'Loyer du studio', pass: 'Forfait Navigo', phone: 'Téléphone', internet: 'Box internet', insurance: 'Assurance habitation',
    netflix: 'Netflix', music: 'Spotify Student', icloud: 'iCloud+', gym: 'Salle de sport', power: 'Facture d’électricité',
    pac: 'Versement au plan ETF', fund: 'Fonds imprévus',
    monoprix: 'Courses Monoprix', lidl: 'Courses Lidl', market: 'Marché du samedi', bakery: 'Boulangerie', bistro: 'Dîner au bistrot',
    bar: 'Apéro avec les collègues', cinema: 'Cinéma', books: 'Livres pour la fac', clothes: 'Vêtements', pharmacy: 'Pharmacie',
    velib: 'Vélib’', museum: 'Musée', gift: 'Cadeau d’anniversaire', coffee: 'Café avant les cours', canteen: 'Déjeuner au resto U',
    trainLyon: 'Train pour Lyon', flight: 'Vol pour Lisbonne', hostel: 'Auberge à Lisbonne', trainBru: 'Train pour Bruxelles', hotel: 'Hôtel à Bruxelles',
    idCard: "Carte d'identité", license: 'Permis de conduire', healthCard: 'Carte européenne d’assurance maladie', goal: 'Voyage au Japon', laptop: 'Nouvel ordinateur',
  },
  es: {
    salary: 'Sueldo media jornada (cafetería)', parents: 'Ayuda de los padres', caf: 'Ayuda para el alquiler (CAF)',
    rent: 'Alquiler del estudio', pass: 'Abono Navigo', phone: 'Teléfono', internet: 'Internet de casa', insurance: 'Seguro del hogar',
    netflix: 'Netflix', music: 'Spotify Student', icloud: 'iCloud+', gym: 'Gimnasio', power: 'Factura de la luz',
    pac: 'Aportación al plan ETF', fund: 'Fondo de imprevistos',
    monoprix: 'Compra Monoprix', lidl: 'Compra Lidl', market: 'Mercado del sábado', bakery: 'Panadería', bistro: 'Cena en el bistró',
    bar: 'Cañas con los compañeros', cinema: 'Cine', books: 'Libros de la universidad', clothes: 'Ropa', pharmacy: 'Farmacia',
    velib: 'Vélib’', museum: 'Museo', gift: 'Regalo de cumpleaños', coffee: 'Café antes de clase', canteen: 'Comida en el comedor',
    trainLyon: 'Tren a Lyon', flight: 'Vuelo a Lisboa', hostel: 'Albergue en Lisboa', trainBru: 'Tren a Bruselas', hotel: 'Hotel en Bruselas',
    idCard: 'DNI', license: 'Carné de conducir', healthCard: 'Tarjeta sanitaria europea', goal: 'Viaje a Japón', laptop: 'Ordenador nuevo',
  },
}

// nomi delle parti del capitale e degli investimenti (generici, nessun prodotto reale)
const NAMES: Record<Lang, string[]> = {
  it: ['Fondo di emergenza', 'Liquidità', 'Giappone', 'ETF azionario mondiale', 'Conto deposito'],
  en: ['Emergency fund', 'Cash', 'Japan', 'Global equity ETF', 'Savings deposit'],
  fr: ['Fonds d’urgence', 'Liquidités', 'Japon', 'ETF actions monde', 'Compte à terme'],
  es: ['Fondo de emergencia', 'Liquidez', 'Japón', 'ETF de renta variable global', 'Depósito'],
}

export function demoAppData(today: string, lang = 'it'): AppData {
  const L = (lang in TEXT ? lang : 'en') as Lang
  const tx = TEXT[L], N = NAMES[L]
  const cur = monthOf(today, 1)
  const months = [prevMonth(prevMonth(prevMonth(cur))), prevMonth(prevMonth(cur)), prevMonth(cur), cur]
  // spese variabili un po' diverse ogni mese, così andamento e confronti hanno qualcosa da mostrare
  const factor = [1.1, 1.03, 1, 0.94]
  // le spese fisse di ogni mese: affitto (esce prima della divisione), trasporti, casa e abbonamenti
  const recurring: Recurring[] = [
    { name: tx.rent, amount: 690, category: 'rent', day: 1, active: true },
    { name: tx.pass, amount: 38.5, category: 'transport', day: 2, active: true },
    { name: tx.phone, amount: 9.99, category: 'fixedCosts', day: 6, active: true },
    { name: tx.internet, amount: 24.99, category: 'fixedCosts', day: 8, active: true },
    { name: tx.gym, amount: 24.99, category: 'fixedCosts', day: 10, active: true },
    { name: tx.netflix, amount: 7.99, category: 'fixedCosts', day: 12, active: true },
    { name: tx.insurance, amount: 8.5, category: 'fixedCosts', day: 15, active: true },
    { name: tx.music, amount: 5.99, category: 'fixedCosts', day: 18, active: true },
    { name: tx.icloud, amount: 0.99, category: 'fixedCosts', day: 20, active: true },
  ]
  // categorie dello studente (aiuto dei genitori, università), ma con la regola classica 55/20/15/10: lavora e investe
  const student = applyPersona(defaultSettings({ firstMonth: months[0], recurring }), 'student')
  const shares: Record<string, number> = { essentials: 0.55, qualityOfLife: 0.2, safetyFund: 0.15, investments: 0.1 }
  const base = { ...student, buckets: student.buckets.map(b => ({ ...b, share: shares[b.id] ?? b.share })) }
  // gli abbonamenti: monogramma, rinnovo e costo annuale (Profilo → Abbonamenti e ricorrenti); Netflix è appena aumentato
  const subs: Record<string, { service: string | null; prices?: { date: string; from: number; to: number }[] }> = {
    [tx.phone]: { service: null }, [tx.gym]: { service: 'gym' }, [tx.music]: { service: 'spotify' }, [tx.icloud]: { service: 'icloud' },
    [tx.netflix]: { service: 'netflix', prices: [{ date: addDays(today, -9), from: 5.99, to: 7.99 }] },
  }
  const settings = { ...base, events: base.events.map(e => subs[e.title] ? { ...e, kind: 'subscription' as const, method: 'card', ...subs[e.title] } : e) }
  // entrate previste, la bolletta da pagare a mano e i documenti, così calendario, "Adesso" e Documenti hanno qualcosa da mostrare
  // (le voci del calendario non cambiano i conti: i soldi arrivano dai movimenti)
  const start = makeDate(months[0].year, months[0].month, 1)
  const monthly = { every: 1, unit: 'month' as const }
  settings.events.push(
    { id: 'demo-ev-salary', kind: 'salary', title: tx.salary, amount: 1050, category: null, date: addDays(start, 1), repeat: monthly, until: null, done: [], active: true },
    { id: 'demo-ev-parents', kind: 'income', title: tx.parents, amount: 250, category: null, date: start, repeat: monthly, until: null, done: [], active: true },
    { id: 'demo-ev-caf', kind: 'income', title: tx.caf, amount: 190, category: null, date: addDays(start, 4), repeat: monthly, until: null, done: [], active: true },
    // la luce si paga a mano ed è scaduta da tre giorni: "Adesso" la ricorda con il pulsante Fatto
    { id: 'demo-ev-power', kind: 'bill', title: tx.power, amount: 34.6, category: 'fixedCosts', date: addDays(today, -3), repeat: monthly, until: null, done: [], active: true, nag: true },
    // la patente scade presto (avviso in "Adesso"), la carta d'identità tra un mese, la tessera sanitaria è lontana
    { id: 'demo-ev-license', kind: 'document', title: tx.license, amount: null, category: null, date: addDays(today, 12), repeat: null, until: null, done: [], active: true,
      reminders: [{ days: 30 }], doc: { category: 'car' } },
    { id: 'demo-ev-idcard', kind: 'document', title: tx.idCard, amount: null, category: null, date: addDays(today, 38), repeat: null, until: null, done: [], active: true,
      reminders: [{ days: 30 }, { days: 7 }], doc: { category: 'personal' } },
    { id: 'demo-ev-health', kind: 'document', title: tx.healthCard, amount: null, category: null, date: addDays(today, 420), repeat: null, until: null, done: [], active: true,
      doc: { category: 'health' } },
  )
  settings.buckets.forEach((b, i) => { b.startingBalance = [40, 20, 150, 0][i] })

  // [giorno, testo, categoria, importo]: ogni mese
  const rows: [number, string, string, number][] = [
    [1, 'parents', 'allowance', 250],
    [2, 'salary', 'salary', 1050],
    [4, 'lidl', 'groceries', 31.4],
    [5, 'caf', 'extraIncome', 190],
    [6, 'bakery', 'eatingOut', 6.8],
    [7, 'books', 'university', 24.9],
    [9, 'bar', 'eatingOut', 16],
    [10, 'pac', 'investmentsSaving', 80],
    [11, 'monoprix', 'groceries', 42.3],
    [12, 'velib', 'transport', 3.1],
    [13, 'cinema', 'funShopping', 11.5],
    [16, 'pharmacy', 'health', 12.4],
    [17, 'market', 'groceries', 22],
    [19, 'bistro', 'eatingOut', 27.5],
    [21, 'lidl', 'groceries', 29.8],
    [23, 'museum', 'funShopping', 13],
    [25, 'fund', 'safetyFundSaving', 60],
    [26, 'clothes', 'funShopping', 39.9],
    [28, 'monoprix', 'groceries', 36.2],
  ]
  // [mese, giorno, testo, categoria, importo]: una volta sola; i viaggi si pagano con i risparmi
  const once: [number, number, string, string, number][] = [
    [0, 14, 'trainLyon', 'travel', 58], [1, 8, 'flight', 'travel', 89], [1, 9, 'hostel', 'travel', 120],
    [1, 20, 'gift', 'gifts', 25], [2, 18, 'trainBru', 'travel', 49], [2, 19, 'hotel', 'travel', 75],
  ]
  const todayDay = parseDate(today).day
  const txs: Transaction[] = []
  months.forEach((ym, m) => {
    rows.forEach(([day, key, category, amount], i) => {
      if (ym === cur && day > todayDay) return                      // niente movimenti nel futuro
      txs.push({ id: `demo-${ym.month}-${i}`, date: makeDate(ym.year, ym.month, day), description: tx[key], category,
                 amount: VARIABLE.has(category) ? Math.round(amount * factor[m] * 100) / 100 : amount, paidFrom: null })
    })
  })
  once.forEach(([m, day, key, category, amount], i) => {
    const date = makeDate(months[m].year, months[m].month, day)
    if (date <= today) txs.push({ id: `demo-once-${i}`, date, description: tx[key], category, amount, paidFrom: category === 'travel' ? SAVINGS : null })
  })
  // le spese di oggi: un caffè e il pranzo, così "Oggi" ha qualche movimento
  txs.push({ id: 'demo-today-coffee', date: today, description: tx.coffee, category: 'eatingOut', amount: 1.3, paidFrom: null },
    { id: 'demo-today-canteen', date: today, description: tx.canteen, category: 'eatingOut', amount: 3.3, paidFrom: null })
  // slancio di esempio: 12 giorni di fila fino a oggi
  const activity = Array.from({ length: 12 }, (_, i) => addDays(today, i - 11))
  // due obiettivi: il Giappone a buon punto, il computer appena cominciato
  const goals = [
    { id: 'demo-goal', name: tx.goal, target: 1800, deadline: `${months[3].year + 1}-07`, icon: 'plane',
      contributions: months.map((m, i) => ({ id: `demo-gc-${i}`, date: makeDate(m.year, m.month, 3), amount: 120 })).filter(x => x.date <= today),
      createdAt: start, updatedAt: new Date(0).toISOString() },
    { id: 'demo-goal-laptop', name: tx.laptop, target: 900, deadline: `${months[3].year + 1}-09`, icon: 'briefcase',
      contributions: months.slice(2).map((m, i) => ({ id: `demo-gl-${i}`, date: makeDate(m.year, m.month, 4), amount: 50 })).filter(x => x.date <= today),
      createdAt: makeDate(months[2].year, months[2].month, 1), updatedAt: new Date(0).toISOString() },
  ]
  // capitale di partenza: i risparmi, in tre destinazioni (una collegata al viaggio in Giappone, che paga i viaggi)
  settings.capital = {
    date: start,
    parts: [
      { id: 'demo-cap-1', name: N[0], kind: 'emergency', amount: 1800, policy: 'emergency', rate: 2.5, compound: 'month' },
      { id: 'demo-cap-2', name: N[1], kind: 'liquid', amount: 700, policy: 'always' },
      { id: 'demo-cap-3', name: N[2], kind: 'goal', amount: 500, policy: 'big', bigPurchases: ['travel'], goalId: goals[0].id },
    ],
    history: [{ date: start, total: 3000 }, { date: today, total: 2720 }],
  }
  // il piano di accumulo: una quota di un ETF ogni mese il giorno 10 (e una venduta), il prezzo aggiornato a metà mese; e un conto deposito
  const buy = [78.4, 76.9, 81.2, 83], mid = [77.6, 79.8, 82.5, 84.1]
  const investments: Investments = { ...emptyInvestments(), pac: { monthly: 80, yearlyReturn: 0.05, years: 10 },
    holdings: [{ id: 'demo-etf', name: N[3], type: 'etf', currency: null, units: null, avgPrice: null,
      trades: months.map((m, i) => ({ id: `demo-tr-${i}`, date: makeDate(m.year, m.month, 10), units: 1, price: buy[i] }))
        // e una vendita: una quota a metà del terzo mese, per vedere il guadagno delle vendite
        .concat(months[2] ? [{ id: 'demo-tr-sell', date: makeDate(months[2].year, months[2].month, 16), units: -1, price: mid[2] }] : [])
        .filter(x => x.date <= today),
      prices: months.map((m, i) => ({ date: makeDate(m.year, m.month, 16), price: mid[i] })).filter(x => x.date < today).concat([{ date: today, price: 84.6 }]),
      manualPrice: 84.6 }],
    deposits: [{ id: 'demo-dep', name: N[4], amount: 2000, yearlyRate: 0.03, start, termMonths: 12, compound: 'month' }] }
  return { version: 1, settings, transactions: txs, demo: true, activity, goals, investments }
}
