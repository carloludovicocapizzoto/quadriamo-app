// Sito: calcolatore del numero del giorno e demo che si anima scorrendo la pagina.
(function () {
  // Percentuali iniziali di persona.ts e defaults.ts, sull'entrata dopo l'affitto.
  var RULES = { student: [45, 35, 20, 0], worker: [55, 20, 15, 10] }
  var who = 'student'
  var $ = function (id) { return document.getElementById(id) }
  var lang = function () { return document.documentElement.lang || 'it' }
  var formats = new Map()
  function money(n, digits) {
    var precision = digits == null ? 2 : digits
    var key = lang() + precision
    if (!formats.has(key)) {
      formats.set(key, new Intl.NumberFormat(lang(), { style: 'currency', currency: 'EUR', maximumFractionDigits: precision, minimumFractionDigits: precision }))
    }
    return formats.get(key).format(n)
  }
  var shown = { day: 0, week: 0 }
  var raf = 0
  function countTo(day, week) {
    cancelAnimationFrame(raf)
    var output = document.querySelector('.calc-out')
    output.setAttribute('aria-busy', 'true')
    var a = { day: shown.day, week: shown.week }, t0 = performance.now()
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    function step(t) {
      var k = reduce ? 1 : Math.max(0, Math.min(1, (t - t0) / 450)), e = 1 - Math.pow(1 - k, 3)
      shown.day = a.day + (day - a.day) * e; shown.week = a.week + (week - a.week) * e
      $('calc-day').textContent = money(shown.day); $('calc-week').textContent = money(shown.week, 0)
      if (k < 1) raf = requestAnimationFrame(step)
      else output.removeAttribute('aria-busy')
    }
    raf = requestAnimationFrame(step)
  }
  function calc() {
    if (!$('calc-income')) return
    var income = +$('calc-income').value, rent = +$('calc-rent').value, bills = +$('calc-bills').value
    $('calc-income-v').textContent = money(income, 0); $('calc-rent-v').textContent = money(rent, 0); $('calc-bills-v').textContent = money(bills, 0)
    var r = RULES[who], base = Math.max(0, income - rent)
    var parts = r.map(function (percent) { return base * percent / 100 })
    // Stima per un mese medio: sottrai tutte le bollette dalla somma delle due parti di spesa.
    var day = Math.max(0, parts[0] + parts[1] - bills) / 30.4
    countTo(day, day * 7)
    var max = Math.max.apply(null, parts) || 1
    for (var i = 0; i < 4; i++) {
      $('calc-p' + (i + 1)).textContent = money(parts[i], Number.isInteger(parts[i]) ? 0 : 2)
      $('calc-b' + (i + 1)).style.width = (parts[i] / max * 100) + '%'
    }
    $('calc-warn').hidden = rent <= income && bills <= parts[0]
    $('calc-p4').parentElement.classList.toggle('off', r[3] === 0)
  }
  var profiles = document.querySelectorAll('.calc-who button')
  profiles.forEach(function (b, index) {
    b.addEventListener('keydown', function (event) {
      if (!['ArrowLeft', 'ArrowUp', 'ArrowRight', 'ArrowDown'].includes(event.key)) return
      event.preventDefault()
      var direction = event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 1
      var next = profiles[(index + direction + profiles.length) % profiles.length]
      next.focus()
      next.click()
    })
    b.addEventListener('click', function () {
      who = b.getAttribute('data-who')
      profiles.forEach(function (x) {
        var on = x === b
        x.classList.toggle('on', on)
        x.setAttribute('aria-checked', String(on))
        x.tabIndex = on ? 0 : -1
      })
      calc()
    })
  })
  ;['calc-income', 'calc-rent', 'calc-bills'].forEach(function (id) { var el = $(id); if (el) el.addEventListener('input', calc) })
  var sel = document.querySelector('.lang-select')
  if (sel) sel.addEventListener('change', calc)
  calc()

  // demo: il passo più visibile decide lo stato del telefono
  var phone = document.querySelector('.story-phone')
  var steps = document.querySelectorAll('.story-steps li')
  if (phone && steps.length) {
    var shots = phone.querySelectorAll('.shot')
    var narrow = window.matchMedia('(max-width: 640px)')
    var io = 'IntersectionObserver' in window && new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (!e.isIntersecting) return
        var n = e.target.getAttribute('data-step')
        phone.setAttribute('data-step', n)
        steps.forEach(function (s) { s.classList.toggle('on', s === e.target) })
      })
    }, { rootMargin: '-45% 0px -45% 0px' })
    function arrangeDemo() {
      // Su schermi stretti il telefono fisso coprirebbe il testo. Riutilizziamo le stesse immagini.
      if (io) io.disconnect()
      steps.forEach(function (step, index) {
        if (narrow.matches) step.appendChild(shots[index])
        else {
          phone.appendChild(shots[index])
          if (io) io.observe(step)
        }
      })
    }
    arrangeDemo()
    if (narrow.addEventListener) narrow.addEventListener('change', arrangeDemo)
  }
})()
