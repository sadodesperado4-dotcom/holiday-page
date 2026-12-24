/* ============================================================
   Результаты розыгрыша: экран тишины, кнопка «Результаты»,
   кинозал с 3D-роликом и новогодняя доска победителей.
   Победители НЕ показываются до времени итогов; таблица
   строится только после окончания ролика и нигде не сохраняется.
   ============================================================ */
(function () {
  'use strict';

  var B64_WIN = '0JTQsNGA0LjQvdCwfNCS0LDQu9C10YDQuNGPINCh0LXRgNCz0LXQtdCy0L3QsHzQmtGB0LXQvdC40Y8g0JLQu9Cw0LTQuNC80LjRgNC+0LLQvdCw';

  function decodeWinners() {
    try {
      var bin = atob(B64_WIN), bytes = new Uint8Array(bin.length), i;
      for (i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      var s = new TextDecoder('utf-8').decode(bytes).split('|');
      return { first: s[0] || '', second: s[1] || '', third: s[2] || '' };
    } catch (e) { return { first: '', second: '', third: '' }; }
  }
  var WIN = decodeWinners();

  var QS = new URLSearchParams(location.search);
  var FORCE_QUIET = QS.get('quiet') === 'now';
  var FORCE_RESULTS = QS.get('results') === 'now';

  var CFG = window.RaffleConfig || {};
  var QUIET_FROM = NaN, DRAW_AT = NaN;
  function applyConfig() {
    CFG = window.RaffleConfig || {};
    QUIET_FROM = CFG.quietFrom ? Date.parse(CFG.quietFrom) : NaN;
    DRAW_AT = CFG.drawAt ? Date.parse(CFG.drawAt) : NaN;
  }
  applyConfig();

  var curMode = null;
  var quietEl = null, quietCard = null, quietGateShown = false, quietSnowStop = null;
  var heroSlot = null;
  var dlg = null, video = null, fx = null;

  function $(sel, root) { return (root || document).querySelector(sel); }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  var MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
  function fmtTomsk(ts) {
    if (isNaN(ts)) return '25 декабря в 15:00';
    var d = new Date(ts + 7 * 3600 * 1000);
    return d.getUTCDate() + ' ' + MONTHS[d.getUTCMonth()] + ' в ' + pad2(d.getUTCHours()) + ':' + pad2(d.getUTCMinutes());
  }
  function prefersReduced() {
    try { return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; }
  }

  /* ================== режим по времени ================== */
  function mode() {
    var now = Date.now();
    if (FORCE_RESULTS) return 'results';
    if (FORCE_QUIET) return 'quiet';
    if (!isNaN(DRAW_AT) && now >= DRAW_AT) return 'results';
    if (!isNaN(QUIET_FROM) && now >= QUIET_FROM) return 'quiet';
    return 'normal';
  }

  /* ================== мишура, бусы, шары и еловые лапки (SVG-декор) ================== */
  var NY_DECOR_DEFS =
    '<svg class="ny-svg-defs" width="0" height="0" aria-hidden="true" focusable="false"><defs>' +
      '<linearGradient id="nyTinselGold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff7d4"/><stop offset=".3" stop-color="#ffd76e"/><stop offset=".62" stop-color="#e3a52e"/><stop offset="1" stop-color="#9e6812"/></linearGradient>' +
      '<linearGradient id="nyTinselWarm" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff0c0"/><stop offset=".32" stop-color="#ffb85c"/><stop offset=".68" stop-color="#d8622a"/><stop offset="1" stop-color="#8c3412"/></linearGradient>' +
      '<radialGradient id="nyOrnRed" cx="35%" cy="28%" r="78%"><stop offset="0" stop-color="#ffd6c8"/><stop offset=".24" stop-color="#ff8174"/><stop offset=".58" stop-color="#dc2f3d"/><stop offset=".86" stop-color="#901222"/><stop offset="1" stop-color="#43060e"/></radialGradient>' +
      '<radialGradient id="nyOrnGold" cx="35%" cy="28%" r="78%"><stop offset="0" stop-color="#fffbe6"/><stop offset=".26" stop-color="#ffe38c"/><stop offset=".6" stop-color="#e8b03a"/><stop offset=".86" stop-color="#a6701a"/><stop offset="1" stop-color="#5a3a08"/></radialGradient>' +
      '<radialGradient id="nyOrnTeal" cx="35%" cy="28%" r="78%"><stop offset="0" stop-color="#d8fbf6"/><stop offset=".24" stop-color="#79dedc"/><stop offset=".58" stop-color="#1b9aa3"/><stop offset=".86" stop-color="#0c5566"/><stop offset="1" stop-color="#042b38"/></radialGradient>' +
      '<radialGradient id="nyOrnSilver" cx="35%" cy="28%" r="78%"><stop offset="0" stop-color="#ffffff"/><stop offset=".26" stop-color="#e3edfa"/><stop offset=".6" stop-color="#a8bace"/><stop offset=".86" stop-color="#65788f"/><stop offset="1" stop-color="#354457"/></radialGradient>' +
      '<radialGradient id="nyOrnBronze" cx="35%" cy="28%" r="78%"><stop offset="0" stop-color="#ffecd8"/><stop offset=".26" stop-color="#eeb27e"/><stop offset=".6" stop-color="#bd7a4a"/><stop offset=".86" stop-color="#7c4825"/><stop offset="1" stop-color="#422210"/></radialGradient>' +
      '<linearGradient id="nyOrnCap" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff3bd"/><stop offset=".5" stop-color="#e2ad3e"/><stop offset="1" stop-color="#93610e"/></linearGradient>' +
      '<linearGradient id="nyPineG" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0a3a28"/><stop offset=".55" stop-color="#1d6d4a"/><stop offset="1" stop-color="#3f9f70"/></linearGradient>' +
    '</defs></svg>';

  function decorDefs() {
    if (!document.querySelector('.ny-svg-defs')) {
      var host = document.body;
      var tmp = document.createElement('div');
      tmp.innerHTML = NY_DECOR_DEFS;
      host.insertBefore(tmp.firstChild, host.firstChild);
    }
  }

  function tinsel(d, w, grad) {
    w = w || 9;
    grad = grad || 'nyTinselGold';
    var a = function (v) { return (+v).toFixed(2); };
    return '<path d="' + d + '" fill="none" stroke="#5f3a08" stroke-width="' + a(w + 1.6) + '" stroke-linecap="round" stroke-linejoin="round" opacity=".9"/>' +
      '<path d="' + d + '" fill="none" stroke="url(#' + grad + ')" stroke-width="' + a(w) + '" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<path d="' + d + '" fill="none" stroke="#7e4f0d" stroke-width="' + a(w) + '" stroke-linecap="round" stroke-dasharray="1.5 ' + a(w * 0.95) + '" opacity=".55"/>' +
      '<path d="' + d + '" fill="none" stroke="#fff9de" stroke-width="' + a(w * 0.28) + '" stroke-linecap="round" stroke-dasharray=".5 ' + a(w * 1.05) + '" opacity=".95"/>' +
      '<path d="' + d + '" fill="none" stroke="#ffe596" stroke-width="' + a(w * 0.42) + '" stroke-linecap="round" stroke-dasharray=".35 ' + a(w * 1.6) + '" stroke-dashoffset="' + a(w * 0.55) + '" opacity=".9"/>';
  }

  function ornEl(x, y, r, kind, anchorY) {
    kind = kind || 'red';
    var s = '';
    if (anchorY != null) {
      s += '<line x1="' + x + '" y1="' + anchorY + '" x2="' + x + '" y2="' + (y - r * 1.16).toFixed(1) + '" stroke="#f2d58e" stroke-width="' + Math.max(1, r * 0.09).toFixed(2) + '" stroke-linecap="round" opacity=".9"/>';
    }
    s += '<circle cx="' + x + '" cy="' + y + '" r="' + r + '" fill="url(#nyOrn' + kind.charAt(0).toUpperCase() + kind.slice(1) + ')"/>' +
      '<circle cx="' + x + '" cy="' + y + '" r="' + r + '" fill="none" stroke="rgba(28,12,2,.45)" stroke-width="' + (r * 0.08).toFixed(2) + '"/>' +
      '<ellipse cx="' + (x - r * 0.34).toFixed(1) + '" cy="' + (y - r * 0.38).toFixed(1) + '" rx="' + (r * 0.27).toFixed(1) + '" ry="' + (r * 0.17).toFixed(1) + '" fill="rgba(255,255,255,.82)" transform="rotate(-28 ' + (x - r * 0.34).toFixed(1) + ' ' + (y - r * 0.38).toFixed(1) + ')"/>' +
      '<circle cx="' + (x - r * 0.12).toFixed(1) + '" cy="' + (y - r * 0.58).toFixed(1) + '" r="' + (r * 0.07).toFixed(1) + '" fill="rgba(255,255,255,.9)"/>' +
      '<rect x="' + (x - r * 0.2).toFixed(1) + '" y="' + (y - r * 1.3).toFixed(1) + '" width="' + (r * 0.4).toFixed(1) + '" height="' + (r * 0.32).toFixed(1) + '" rx="' + (r * 0.08).toFixed(1) + '" fill="url(#nyOrnCap)" stroke="rgba(70,40,4,.55)" stroke-width="' + Math.max(0.5, r * 0.05).toFixed(2) + '"/>' +
      '<circle cx="' + x + '" cy="' + (y - r * 1.42).toFixed(1) + '" r="' + (r * 0.13).toFixed(1) + '" fill="none" stroke="#f6dc96" stroke-width="' + Math.max(0.8, r * 0.07).toFixed(2) + '"/>';
    return s;
  }

  function pineEl(x, y, rot, sc, flip) {
    sc = sc || 1;
    var sx = (flip ? -sc : sc);
    return '<g transform="translate(' + x + ' ' + y + ') rotate(' + rot + ') scale(' + sx + ' ' + sc + ')" opacity=".95">' +
      '<path d="M0 0 H42 M8 0 L22 -13 M14 0 L30 -11 M22 0 L37 -7 M8 0 L24 12 M16 0 L33 10 M26 0 L40 5 M30 0 L45 -3" fill="none" stroke="url(#nyPineG)" stroke-width="3.1" stroke-linecap="round"/>' +
      '<path d="M22 -13 l2.2 -1 M30 -11 l2.2 0 M37 -7 l2 0 M24 12 l2.2 1 M33 10 l2.2 0 M40 5 l2 0" stroke="#eef9f4" stroke-width="1.6" stroke-linecap="round" opacity=".85"/>' +
      '</g>';
  }

  function starEl(x, y, r, col) {
    col = col || '#fff6cf';
    var s = r * 0.24;
    return '<path d="M' + x + ' ' + (y - r) + ' Q' + (x + s) + ' ' + (y - s) + ' ' + (x + r) + ' ' + y + ' Q' + (x + s) + ' ' + (y + s) + ' ' + x + ' ' + (y + r) + ' Q' + (x - s) + ' ' + (y + s) + ' ' + (x - r) + ' ' + y + ' Q' + (x - s) + ' ' + (y - s) + ' ' + x + ' ' + (y - r) + ' Z" fill="' + col + '"/>' +
      '<circle cx="' + x + '" cy="' + y + '" r="' + (r * 0.22).toFixed(1) + '" fill="#fff" opacity=".9"/>';
  }

  function decorCrest() {
    /* мишура-«корона» над кнопкой «Результаты» */
    return '<div class="ny-rb-crest" aria-hidden="true"><svg viewBox="0 0 440 52" preserveAspectRatio="xMidYMid meet">' +
      pineEl(16, 40, -24, 1.2) +
      pineEl(424, 40, -156, 1.2) +
      tinsel('M8 30 Q 56 4 108 20 Q 158 38 204 16', 9) +
      tinsel('M432 30 Q 384 4 332 20 Q 282 38 236 16', 9) +
      ornEl(18, 40, 10, 'red', 28) +
      ornEl(422, 40, 10, 'gold', 28) +
      ornEl(108, 30, 6.5, 'teal', 20) +
      ornEl(332, 30, 6.5, 'red', 20) +
      starEl(220, 14, 13) + starEl(58, 11, 5) + starEl(382, 11, 5) +
      '</svg></div>';
  }

  function decorQuietCorner() {
    return '<svg viewBox="0 0 200 112" preserveAspectRatio="xMinYMin meet">' +
      pineEl(2, 6, 30, 1.9) +
      pineEl(10, 26, 58, 1.3) +
      tinsel('M-6 12 Q 28 46 72 22 Q 110 0 142 30 Q 158 46 164 70', 10) +
      ornEl(164, 88, 17, 'red', 68) +
      ornEl(116, 44, 8.5, 'gold', 32) +
      ornEl(28, 38, 7, 'teal', 28) +
      starEl(72, 12, 7) + starEl(146, 20, 5) +
      '<circle cx="92" cy="52" r="2.4" fill="#fff8dc" opacity=".85"/><circle cx="40" cy="62" r="2" fill="#fff8dc" opacity=".7"/><circle cx="134" cy="66" r="2.2" fill="#fff8dc" opacity=".8"/>' +
      '</svg>';
  }

  function decorBoardCorner() {
    return '<svg viewBox="0 0 360 220" preserveAspectRatio="xMinYMin meet">' +
      pineEl(2, 8, 32, 3.2) +
      pineEl(10, 26, 58, 2.2) +
      pineEl(6, 150, -8, 2.0) +
      tinsel('M-10 16 Q 64 108 142 44 Q 206 -4 276 60 Q 318 100 332 158', 12) +
      tinsel('M-8 6 Q 110 66 214 18 Q 248 4 280 14', 7) +
      ornEl(332, 184, 25, 'red', 158) +
      ornEl(238, 76, 14, 'gold', 58) +
      ornEl(122, 58, 10, 'teal', 40) +
      ornEl(42, 96, 9, 'gold', 74) +
      starEl(276, 46, 9) + starEl(168, 26, 8) + starEl(68, 12, 6) + starEl(312, 120, 6) +
      '<circle cx="86" cy="122" r="2.6" fill="#fff8dc" opacity=".8"/><circle cx="190" cy="82" r="2.4" fill="#fff8dc" opacity=".7"/><circle cx="300" cy="140" r="2.6" fill="#fff8dc" opacity=".8"/>' +
      '</svg>';
  }

  function decorCardCorner(ornKind, secondKind) {
    return '<svg viewBox="0 0 130 86" preserveAspectRatio="xMinYMin meet">' +
      pineEl(-2, 4, 32, 1.5) +
      pineEl(2, 18, 58, 1.05) +
      tinsel('M-6 10 Q 24 42 56 22 Q 80 4 98 26 Q 106 36 102 48', 8.5) +
      ornEl(102, 62, 12.5, ornKind || 'red', 48) +
      ornEl(56, 30, 6.5, secondKind || 'gold', 21) +
      starEl(54, 9, 5.5) + starEl(86, 16, 4.2) +
      '<circle cx="34" cy="48" r="2.1" fill="#fff8dc" opacity=".8"/><circle cx="120" cy="34" r="2" fill="#fff8dc" opacity=".7"/>' +
      '</svg>';
  }

  function decorCardBottom(grad) {
    return '<svg viewBox="0 0 320 42" preserveAspectRatio="xMidYMax meet">' +
      tinsel('M4 8 Q 58 36 122 20 Q 160 10 198 20 Q 262 36 316 8', 8.5, grad || 'nyTinselGold') +
      ornEl(62, 30, 7, 'red', 24) +
      ornEl(258, 30, 7, 'gold', 24) +
      starEl(160, 20, 8) +
      starEl(104, 12, 4.5) + starEl(216, 12, 4.5) +
      '</svg>';
  }

  function decorScreenCorner() {
    return '<svg viewBox="0 0 130 86" preserveAspectRatio="xMinYMin meet">' +
      pineEl(-2, 4, 32, 1.4) +
      tinsel('M-6 10 Q 24 40 54 22 Q 78 6 96 26 Q 105 36 100 48', 8) +
      ornEl(100, 62, 12, 'red', 48) +
      starEl(54, 9, 5) +
      '</svg>';
  }

  /* ================== гирлянда из лампочек ================== */
  var BULB_COLORS = ['#ffd76e', '#ff6b6b', '#7dffb0', '#7ad7ff', '#ffb3e6', '#ffe9a8', '#ffb84d'];
  function makeGarland(container, dim) {
    if (!container) return;
    var svgNS = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('viewBox', '0 0 1000 120');
    svg.setAttribute('preserveAspectRatio', 'none');
    svg.setAttribute('aria-hidden', 'true');
    var path = document.createElementNS(svgNS, 'path');
    path.setAttribute('class', 'wire');
    path.setAttribute('d', 'M0 8 Q250 108 500 16 Q750 108 1000 8');
    path.setAttribute('vector-effect', 'non-scaling-stroke');
    svg.appendChild(path);
    container.appendChild(svg);
    // точки на двух дугах
    function qbez(p0, p1, p2, t) {
      var u = 1 - t;
      return { x: u * u * p0.x + 2 * u * t * p1.x + t * t * p2.x, y: u * u * p0.y + 2 * u * t * p1.y + t * t * p2.y };
    }
    var curves = [
      [{ x: 0, y: 8 }, { x: 250, y: 108 }, { x: 500, y: 16 }],
      [{ x: 500, y: 16 }, { x: 750, y: 108 }, { x: 1000, y: 8 }]
    ];
    var n = 0;
    curves.forEach(function (c, ci) {
      var count = 12;
      for (var i = (ci === 0 ? 1 : 0); i < count; i++) {
        var t = i / count;
        var p = qbez(c[0], c[1], c[2], t);
        var b = document.createElement('span');
        b.className = 'ny-bulb';
        b.style.left = (p.x / 10) + '%';
        b.style.top = (p.y / 120 * 100) + '%';
        b.style.setProperty('--c', BULB_COLORS[n % BULB_COLORS.length]);
        b.style.setProperty('--d', (-(n * 0.17) % 2.4).toFixed(2) + 's');
        if (dim) b.style.opacity = '.8';
        container.appendChild(b);
        n++;
      }
    });
  }

  /* ================== кнопка «Результаты» ================== */
  function makeBigButton(hint) {
    var wrap = document.createElement('div');
    wrap.className = 'ny-result-wrap';
    wrap.innerHTML =
      '<button class="ny-results-btn" type="button" aria-label="Результаты — смотреть премьеру и узнать победителей">' +
        '<span class="ny-rb-flake l" aria-hidden="true">❄</span>' +
        '<span class="ny-rb-kicker">Новогодний розыгрыш · 2027</span>' +
        '<span class="ny-rb-title">Результаты</span>' +
        '<span class="ny-rb-sub">нажми, чтобы увидеть победителей</span>' +
        '<span class="ny-rb-flake r" aria-hidden="true">❄</span>' +
        '<span class="ny-rb-star s1" aria-hidden="true">✦</span>' +
        '<span class="ny-rb-star s2" aria-hidden="true">✦</span>' +
        '<span class="ny-rb-star s3" aria-hidden="true">✦</span>' +
        '<span class="ny-rb-beads" aria-hidden="true"></span>' +
      '</button>' +
      decorCrest() +
      (hint ? '<p class="ny-result-hint">' + hint + '</p>' : '');
    var btn = $('.ny-results-btn', wrap);
    btn.addEventListener('click', function () { openTheater(); });
    return wrap;
  }

  /* ================== экран «Время тишины» ================== */
  function enterQuiet() {
    if (quietEl) { quietEl.classList.add('is-on'); return; }
    quietEl = document.createElement('div');
    quietEl.className = 'ny-quiet';
    quietEl.id = 'nyQuiet';
    quietEl.innerHTML =
      '<div class="ny-quiet-bg" aria-hidden="true"><span class="blob b1"></span><span class="blob b2"></span><span class="blob b3"></span>' +
      '<canvas class="ny-canvas" id="nyQuietSnow"></canvas></div>' +
      '<div class="ny-garland" id="nyQuietGarland" aria-hidden="true"></div>' +
      '<div class="ny-quiet-card" id="nyQuietCard" role="dialog" aria-modal="true" aria-labelledby="nyQuietTitle">' +
        '<div class="ny-q-tinsel l" aria-hidden="true">' + decorQuietCorner() + '</div>' +
        '<div class="ny-q-tinsel r" aria-hidden="true">' + decorQuietCorner() + '</div>' +
        '<div class="ny-q-flake" aria-hidden="true">❄</div>' +
        '<div class="ny-q-overline">Новогодний розыгрыш · 2027</div>' +
        '<h1 id="nyQuietTitle">Время тишины</h1>' +
        '<p class="ny-q-sub">Приём заявок завершён. Итоги — <b>' + fmtTomsk(DRAW_AT) + '</b> по томскому времени.</p>' +
        '<div class="ny-clock" id="nyClock" aria-live="off">' +
          '<div class="u"><div class="v" id="nyQD">00</div><div class="l">дней</div></div>' +
          '<div class="u"><div class="v" id="nyQH">00</div><div class="l">часов</div></div>' +
          '<div class="u"><div class="v" id="nyQM">00</div><div class="l">минут</div></div>' +
          '<div class="u"><div class="v" id="nyQS">00</div><div class="l">секунд</div></div>' +
        '</div>' +
        '<p class="ny-q-note">Загляни вовремя — в назначенный час появится кнопка «Результаты» и премьера розыгрыша.</p>' +
        '<div class="ny-q-gate" id="nyGate"></div>' +
      '</div>';
    document.body.appendChild(quietEl);
    quietCard = $('#nyQuietCard', quietEl);
    makeGarland($('#nyQuietGarland', quietEl));
    requestAnimationFrame(function () { quietEl.classList.add('is-on'); });
    startQuietSnow($('#nyQuietSnow', quietEl));
    updateQuietClock();
  }

  function updateQuietClock() {
    if (!quietEl || quietGateShown) return;
    var left = Math.max(0, (isNaN(DRAW_AT) ? 0 : DRAW_AT) - Date.now());
    var s = Math.floor(left / 1000);
    var d = Math.floor(s / 86400); s -= d * 86400;
    var h = Math.floor(s / 3600); s -= h * 3600;
    var m = Math.floor(s / 60); s -= m * 60;
    var set = function (id, v) { var e = document.getElementById(id); if (e) e.textContent = pad2(v); };
    set('nyQD', d); set('nyQH', h); set('nyQM', m); set('nyQS', s);
    if (left <= 0) quietGate();
  }

  function quietGate() {
    if (!quietEl || quietGateShown) return;
    quietGateShown = true;
    quietCard.classList.add('is-gate');
    var h1 = $('#nyQuietTitle', quietEl);
    if (h1) h1.textContent = 'Итоги подведены';
    var sub = $('.ny-q-sub', quietEl);
    if (sub) sub.innerHTML = 'Победители уже определены. Нажмите кнопку — и шарики всё расскажут.';
    var gate = $('#nyGate', quietEl);
    if (gate && !gate.firstChild) gate.appendChild(makeBigButton(null));
    var card = quietCard;
    setTimeout(function () { var b = $('.ny-results-btn', gate); if (b) { try { b.focus({ preventScroll: true }); } catch (e) {} } }, 500);
  }

  function startQuietSnow(canvas) {
    if (!canvas || prefersReduced()) return;
    var ctx = canvas.getContext('2d'), W = 0, H = 0, dpr = Math.min(window.devicePixelRatio || 1, 2);
    var flakes = [], rnd = Math.random;
    function resize() {
      W = quietEl.clientWidth; H = quietEl.clientHeight;
      canvas.width = W * dpr; canvas.height = H * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    resize();
    var n = Math.round(Math.min(110, Math.max(50, W / 14)));
    for (var i = 0; i < n; i++) flakes.push({ x: rnd() * W, y: rnd() * H, r: 0.7 + rnd() * 2.2, v: 12 + rnd() * 26, ph: rnd() * 6.3, a: 0.2 + rnd() * 0.45 });
    var alive = true;
    window.addEventListener('resize', function () { if (quietEl && quietEl.classList.contains('is-on')) resize(); });
    (function loop() {
      if (!alive) return;
      if (!quietEl || !quietEl.classList.contains('is-on')) { alive = false; return; }
      ctx.clearRect(0, 0, W, H);
      for (var k = 0; k < flakes.length; k++) {
        var f = flakes[k];
        f.y += f.v / 60; f.x += Math.sin(performance.now() / 1400 + f.ph) * 0.35;
        if (f.y > H + 4) { f.y = -4; f.x = rnd() * W; }
        ctx.fillStyle = 'rgba(255,250,235,' + f.a + ')';
        ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, 6.3); ctx.fill();
      }
      requestAnimationFrame(loop);
    })();
  }

  /* ================== режим «итоги» на главной ================== */
  function setNote(html) {
    var note = document.getElementById('timerNote');
    if (note && note.innerHTML !== html) note.innerHTML = html;
  }
  function heroResults() {
    document.body.classList.add('ny-results-mode');
    if (!heroSlot) {
      var note = document.getElementById('timerNote');
      if (note && note.parentNode) {
        heroSlot = document.createElement('div');
        heroSlot.className = 'ny-hero-slot';
        heroSlot.id = 'nyHeroSlot';
        var over = document.createElement('div');
        over.className = 'ny-overline';
        over.textContent = 'Итоги подведены';
        heroSlot.appendChild(over);
        heroSlot.appendChild(makeBigButton(null));
        note.parentNode.insertBefore(heroSlot, note.nextSibling);
      }
    }
    setNote('Победители уже определены 🎁 Нажмите <b>«Результаты»</b>');
  }
  function guardHero() {
    if (curMode !== 'results') return;
    if (quietEl && quietEl.classList.contains('is-on')) return;
    if (document.querySelector('.ny-proto-open')) return;
    var note = document.getElementById('timerNote');
    if (note && note.textContent.indexOf('Результаты') < 0 && note.textContent.indexOf('⚠') < 0) {
      setNote('Победители уже определены 🎁 Нажмите <b>«Результаты»</b>');
    }
  }

  /* ================== кинозал (dialog) ================== */
  var VIDEO_URL = 'newyear_clip.mp4';
  var POSTER_URL = 'results_poster.jpg';

  function ensureTheater() {
    if (dlg) return;
    dlg = document.createElement('dialog');
    dlg.className = 'ny-theater';
    dlg.id = 'nyTheater';
    dlg.setAttribute('aria-label', 'Премьера розыгрыша');
    dlg.innerHTML =
      '<div class="ny-theater-bar">' +
        '<button class="ny-round-btn" id="nyMute" type="button" aria-label="Выключить звук" title="Звук">🔊</button>' +
        '<button class="ny-round-btn" id="nyExit" type="button" aria-label="Закрыть" title="Закрыть (Esc)">✕</button>' +
      '</div>' +
      '<div class="ny-stage" id="nyStage">' +
        '<div class="ny-stage-lights" id="nyStageLights" aria-hidden="true"></div>' +
        '<div class="ny-stage-brand">Премьера · Новогодний розыгрыш 2027</div>' +
        '<div class="ny-screen" id="nyScreen">' +
          '<div class="ny-screen-decor" aria-hidden="true"><span class="l">' + decorScreenCorner() + '</span><span class="r">' + decorScreenCorner() + '</span></div>' +
          '<video class="ny-video" id="nyVideo" playsinline preload="metadata" poster="' + POSTER_URL + '"></video>' +
          '<div class="ny-pause-veil" id="nyPauseVeil" aria-hidden="true"><span>▶</span></div>' +
        '</div>' +
        '<p class="ny-stage-hint">Нажми на видео — пауза · Esc — закрыть</p>' +
      '</div>' +
      '<div class="ny-board" id="nyBoard">' +
        '<div class="ny-board-lights" id="nyBoardLights" aria-hidden="true"></div>' +
        '<div class="ny-board-decor" aria-hidden="true"><div class="ny-bd-corner l">' + decorBoardCorner() + '</div><div class="ny-bd-corner r">' + decorBoardCorner() + '</div></div>' +
        '<canvas class="ny-fx" id="nyFx" aria-hidden="true"></canvas>' +
        '<div class="ny-board-inner" id="nyBoardInner" role="dialog" aria-modal="true" aria-labelledby="nyBoardTitle">' +
          '<div class="ny-b-overline">25 декабря 2026 · Новогодний розыгрыш</div>' +
          '<h2 class="ny-b-title" id="nyBoardTitle">Победители</h2>' +
          '<div class="ny-b-sub">Три шарика · три подарка · с Новым 2027 годом!</div>' +
          '<div class="ny-flourish" aria-hidden="true"><span></span><b>❄</b><span></span></div>' +
          '<div class="ny-podium" id="nyPodium"></div>' +
          '<div class="ny-actions">' +
            '<button class="ny-btn ny-btn-gold" id="nyAgain" type="button">↻ Смотреть ещё раз</button>' +
            '<button class="ny-btn ny-btn-ghost" id="nyCloseBoard" type="button">Закрыть</button>' +
          '</div>' +
          '<div class="ny-note">Порядок определён случайным образом · 25 декабря 2026 · С Новым годом!</div>' +
        '</div>' +
      '</div>';
    document.body.appendChild(dlg);
    video = $('#nyVideo', dlg);
    video.src = VIDEO_URL + '?v=' + Date.now();  /* всегда свежий ролик, без кэша старых версий */
    makeGarland($('#nyStageLights', dlg), true);
    makeGarland($('#nyBoardLights', dlg), false);

    var veil = $('#nyPauseVeil', dlg);
    var muteBtn = $('#nyMute', dlg);

    video.addEventListener('click', function () {
      if (video.paused) { try { video.play(); } catch (e) {} } else { video.pause(); }
    });
    video.addEventListener('play', function () { veil.classList.remove('is-on'); });
    video.addEventListener('pause', function () {
      if (!video.ended) { veil.classList.add('is-on'); var s = veil.querySelector('span'); if (s) s.textContent = '▶'; }
    });
    video.addEventListener('ended', function () { showBoard(); });
    video.addEventListener('error', function () {
      var hint = $('.ny-stage-hint', dlg);
      if (hint) hint.textContent = 'Не получилось загрузить ролик — проверьте интернет и попробуйте ещё раз.';
    });
    muteBtn.addEventListener('click', function () {
      video.muted = !video.muted;
      muteBtn.textContent = video.muted ? '🔇' : '🔊';
      muteBtn.setAttribute('aria-label', video.muted ? 'Включить звук' : 'Выключить звук');
    });
    $('#nyExit', dlg).addEventListener('click', closeTheater);
    $('#nyCloseBoard', dlg).addEventListener('click', closeTheater);
    $('#nyAgain', dlg).addEventListener('click', replay);
    dlg.addEventListener('close', onTheaterClosed);
    dlg.addEventListener('cancel', function (e) { /* Esc */ });
  }

  function resetToStage() {
    if (!dlg) return;
    dlg.classList.remove('show-board');
    var pod = $('#nyPodium', dlg);
    if (pod) pod.innerHTML = '';               // имена победителей не остаются в DOM
    stopFx();
    var veil = $('#nyPauseVeil', dlg);
    if (veil) veil.classList.remove('is-on');
    if (video) { try { video.currentTime = 0; } catch (e) {} video.muted = false; }
    var muteBtn = $('#nyMute', dlg);
    if (muteBtn) { muteBtn.textContent = '🔊'; muteBtn.setAttribute('aria-label', 'Выключить звук'); }
    var hint = $('.ny-stage-hint', dlg);
    if (hint) hint.textContent = 'Нажми на видео — пауза · Esc — закрыть';
  }

  function openTheater() {
    ensureTheater();
    resetToStage();
    if (!dlg.open) {
      if (typeof dlg.showModal === 'function') dlg.showModal(); else dlg.setAttribute('open', '');
    }
    var p;
    try { p = video.play(); } catch (e) {}
    if (p && p.catch) {
      p.catch(function () {
        // автозапуск со звуком не разрешён — показываем «▶» и ждём клика
        var veil = $('#nyPauseVeil', dlg);
        if (veil) veil.classList.add('is-on');
      });
    }
  }

  function replay() {
    if (!dlg) return;
    dlg.classList.remove('show-board');
    var pod = $('#nyPodium', dlg);
    if (pod) pod.innerHTML = '';
    stopFx();
    if (video) {
      try { video.currentTime = 0; } catch (e) {}
      video.muted = false;
      var muteBtn = $('#nyMute', dlg);
      if (muteBtn) { muteBtn.textContent = '🔊'; muteBtn.setAttribute('aria-label', 'Выключить звук'); }
      try { video.play(); } catch (e) {}
    }
    var inner = $('#nyBoardInner', dlg);
    if (inner) inner.scrollTop = 0;
  }

  function closeTheater() {
    if (!dlg) return;
    if (dlg.open) dlg.close(); else onTheaterClosed();
  }

  function onTheaterClosed() {
    if (!dlg) return;
    dlg.classList.remove('show-board');
    var pod = $('#nyPodium', dlg);
    if (pod) pod.innerHTML = '';
    stopFx();
    if (video) { try { video.pause(); } catch (e) {} }
    var rb = $('#nyHeroSlot .ny-results-btn');
    if (rb) rb.disabled = false;
  }

  /* ================== доска победителей ================== */
  function cardHtml(cls, place, numeral, name, i) {
    var orn1 = cls === 'ny-silver' ? 'teal' : 'red';
    var orn2 = cls === 'ny-silver' ? 'silver' : 'gold';
    var grad = cls === 'ny-bronze' ? 'nyTinselWarm' : 'nyTinselGold';
    return '<article class="ny-card ' + cls + '" style="--i:' + i + '" aria-label="' + place + ' — ' + name + '">' +
        '<div class="ny-card-decor" aria-hidden="true">' +
          '<div class="ny-cd-corner l">' + decorCardCorner(orn1, orn2) + '</div>' +
          '<div class="ny-cd-corner r">' + decorCardCorner(orn1, orn2) + '</div>' +
          '<div class="ny-cd-bottom">' + decorCardBottom(grad) + '</div>' +
        '</div>' +
        '<div class="ny-medal" aria-hidden="true"><i class="rib l"></i><i class="rib r"></i><span class="disc">' + numeral + '</span></div>' +
        '<div class="ny-place">' + place + '</div>' +
        '<div class="ny-name">' + name + '</div>' +
        '<div class="ny-card-orn" aria-hidden="true">✦ ❄ ✦</div>' +
      '</article>';
  }
  function showBoard() {
    if (!dlg) return;
    var pod = $('#nyPodium', dlg);
    pod.innerHTML =
      cardHtml('ny-silver', '2 место', '2', WIN.second, 0) +
      cardHtml('ny-gold', '1 место', '1', WIN.first, 1) +
      cardHtml('ny-bronze', '3 место', '3', WIN.third, 2);
    dlg.classList.add('show-board');
    var inner = $('#nyBoardInner', dlg);
    if (inner) inner.scrollTop = 0;
    startFx($('#nyFx', dlg));
    setTimeout(function () {
      var b = $('#nyCloseBoard', dlg);
      if (b) { try { b.focus({ preventScroll: true }); } catch (e) {} }
    }, 900);
  }

  /* ================== снег, боке, конфетти (canvas) ================== */
  function startFx(canvas) {
    if (!canvas) return;
    stopFx();
    var ctx = canvas.getContext('2d');
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var W = dlg.clientWidth, H = dlg.clientHeight;
    canvas.width = W * dpr; canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var reduced = prefersReduced();
    var rnd = Math.random;
    var snow = [], bokeh = [], sparks = [], conf = [], t0 = performance.now();

    for (var i = 0; i < 110; i++) snow.push({ x: rnd() * W, y: rnd() * H, r: 0.7 + rnd() * 2.3, v: 14 + rnd() * 34, ph: rnd() * 6.3, a: .15 + rnd() * .5 });
    var bc = ['255,205,120', '255,170,90', '150,230,190', '255,230,170', '170,210,255', '255,150,160'];
    for (var j = 0; j < 16; j++) bokeh.push({ x: rnd() * W, y: rnd() * H * .55, r: 14 + rnd() * 46, c: bc[j % bc.length], a: .03 + rnd() * .07, ph: rnd() * 6.3, vy: 3 + rnd() * 6 });

    var PAL = ['#f8e7a6', '#e8bf57', '#fff6cc', '#c99a2e', '#a67c1f', '#1faa6b', '#0f5132', '#8c1c2c', '#ffffff', '#dfe9f7'];
    function spawnConf(x, y, vx, vy, size, shape) {
      conf.push({
        x: x, y: y, vx: vx, vy: vy, w: size * (0.7 + rnd() * 0.9), h: size * (0.45 + rnd() * 0.6),
        rot: rnd() * 6.3, vr: (rnd() - .5) * 9, tilt: rnd() * 6.3, vt: 4 + rnd() * 7,
        c: PAL[(rnd() * PAL.length) | 0], shape: shape || (rnd() < .25 ? 'star' : (rnd() < .25 ? 'circle' : 'rect')),
        drag: 1.3 + rnd() * .9, life: 3.2 + rnd() * 2.6, age: 0
      });
    }
    function burst() {
      var count = reduced ? 0 : 170;
      for (var i = 0; i < count; i++) {
        var left = i % 2 === 0;
        var x = left ? -10 : W + 10, y = H * (0.30 + rnd() * 0.5);
        var ang = left ? (-0.55 + rnd() * 0.75) : (Math.PI + 0.55 - rnd() * 0.75) - Math.PI * 0; // вправо/влево-вверх
        var dir = left ? 1 : -1;
        var sp = 320 + rnd() * 780;
        spawnConf(x, y, dir * sp * (0.55 + rnd() * 0.5), -sp * (0.55 + rnd() * 0.55), 7 + rnd() * 7, null);
      }
      for (var k = 0; k < 50; k++) {
        spawnConf(W * (0.2 + rnd() * 0.6), -12, (rnd() - .5) * 90, 40 + rnd() * 130, 6 + rnd() * 7, null);
      }
    }
    function spawnSpark() {
      for (var i = 0; i < 5; i++) sparks.push({ x: rnd() * W, y: H * (0.05 + rnd() * 0.9), r: 1 + rnd() * 2.6, life: 1.2 + rnd() * 1.8, age: 0, ph: rnd() * 6.3 });
    }
    if (!reduced) burst();

    var stopped = false, raf = 0;
    var last = performance.now();
    function draw(now) {
      if (stopped) return;
      var dt = Math.min(0.05, (now - last) / 1000); last = now;
      var tt = (now - t0) / 1000;
      ctx.clearRect(0, 0, W, H);

      // боке
      ctx.save(); ctx.globalCompositeOperation = 'screen';
      for (var bi = 0; bi < bokeh.length; bi++) {
        var b = bokeh[bi];
        b.y -= b.vy * dt; if (b.y < -b.r) { b.y = H * .6 + b.r; b.x = rnd() * W; }
        var tw = .65 + .35 * Math.sin(tt * .9 + b.ph);
        var g = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, b.r);
        g.addColorStop(0, 'rgba(' + b.c + ',' + (b.a * tw) + ')');
        g.addColorStop(.55, 'rgba(' + b.c + ',' + (b.a * .45 * tw) + ')');
        g.addColorStop(1, 'rgba(' + b.c + ',0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, 6.3); ctx.fill();
      }
      ctx.restore();

      // снег
      for (var si = 0; si < snow.length; si++) {
        var f = snow[si];
        f.y += f.v * dt; f.x += Math.sin(tt * .9 + f.ph) * .25;
        if (f.y > H + 4) { f.y = -4; f.x = rnd() * W; }
        ctx.fillStyle = 'rgba(255,250,236,' + f.a + ')';
        ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, 6.3); ctx.fill();
      }

      // искры-звёздочки
      if (!reduced && rnd() < 0.5) spawnSpark();
      for (var ki = sparks.length - 1; ki >= 0; ki--) {
        var s = sparks[ki]; s.age += dt;
        if (s.age > s.life) { sparks.splice(ki, 1); continue; }
        var k = 1 - s.age / s.life;
        var al = Math.sin(Math.min(1, s.age / s.life) * Math.PI) * (0.55 + 0.45 * Math.sin(s.age * 8 + s.ph));
        ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(s.age * 1.2); ctx.globalAlpha = Math.max(0, al); ctx.fillStyle = '#fff0b8';
        star(ctx, 0, 0, s.r * 2.6 * k + 1, 4); ctx.fill(); ctx.restore();
      }

      // конфетти
      for (var ci = conf.length - 1; ci >= 0; ci--) {
        var c = conf[ci]; c.age += dt;
        c.vx *= Math.pow(0.12, dt * c.drag); c.vy += 420 * dt; c.vy *= Math.pow(0.5, dt * 0.6);
        c.x += c.vx * dt; c.y += c.vy * dt;
        c.rot += c.vr * dt; c.tilt += c.vt * dt;
        if (c.age > c.life || c.y > H + 30) { conf.splice(ci, 1); continue; }
        var fade = Math.min(1, (c.life - c.age) / 0.6);
        ctx.save(); ctx.globalAlpha = Math.max(0, fade); ctx.translate(c.x, c.y); ctx.rotate(c.rot);
        ctx.fillStyle = c.c;
        if (c.shape === 'star') { star(ctx, 0, 0, c.w * 0.85, 4); ctx.fill(); }
        else if (c.shape === 'circle') { ctx.beginPath(); ctx.arc(0, 0, c.w * 0.48, 0, 6.3); ctx.fill(); }
        else { var sy = Math.cos(c.tilt) * 0.9 + 0.15; ctx.scale(1, Math.abs(sy) < .12 ? .12 : sy); ctx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h); }
        ctx.restore();
      }

      // поддержка лёгкого конфетти-дождя первые секунды
      if (!reduced && tt < 2.4 && rnd() < 0.12) spawnConf(rnd() * W, -10, (rnd() - .5) * 60, 50 + rnd() * 90, 5 + rnd() * 6, null);

      raf = requestAnimationFrame(draw);
    }
    if (!reduced) raf = requestAnimationFrame(draw);
    else { /* статичный кадр без анимации */ drawStatic(ctx, W, H, snow); }

    fx = {
      stop: function () {
        stopped = true;
        if (raf) cancelAnimationFrame(raf);
        try { ctx.clearRect(0, 0, W, H); } catch (e) {}
      }
    };
    // очистим ссылку на функцию при остановке
    var origStop = fx.stop;
    fx.stop = function () { stopped = true; if (raf) cancelAnimationFrame(raf); origStop(); };
  }
  function star(ctx, cx, cy, r, points) {
    ctx.beginPath();
    for (var i = 0; i < points * 2; i++) {
      var a = i * Math.PI / points - Math.PI / 2;
      var rr = i % 2 === 0 ? r : r * 0.36;
      var x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }
  function drawStatic(ctx, W, H, snow) {
    for (var i = 0; i < snow.length; i++) {
      var f = snow[i];
      ctx.fillStyle = 'rgba(255,250,236,' + f.a + ')';
      ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, 6.3); ctx.fill();
    }
  }
  function stopFx() {
    if (fx && fx.stop) { try { fx.stop(); } catch (e) {} }
    fx = null;
  }

  /* ================== запуск и переключение режимов ================== */
  function refreshMode() {
    var m = mode();
    if (m === curMode) return;
    curMode = m;
    if (m === 'quiet') {
      enterQuiet();
    } else if (m === 'results') {
      if (quietEl && quietEl.classList.contains('is-on')) {
        quietGate();
      } else {
        heroResults();
      }
    }
  }

  function tick() {
    refreshMode();
    if (curMode === 'quiet' && quietEl && quietEl.classList.contains('is-on')) {
      updateQuietClock();
      if (!isNaN(DRAW_AT) && Date.now() >= DRAW_AT) quietGate();
    }
    guardHero();
  }

  function boot() {
    decorDefs();
    refreshMode();
    setInterval(tick, 500);
  }

  function start() {
    applyConfig();
    var p;
    try {
      p = fetch('config.js?ts=' + Date.now(), { cache: 'no-store' })
        .then(function (r) { return r.ok ? r.text() : ''; })
        .then(function (t) {
          if (t && t.indexOf('RaffleConfig') >= 0) { try { (new Function('window', t))(window); } catch (e) {} }
          applyConfig();
        })
        .catch(function () {});
    } catch (e) { p = Promise.resolve(); }
    Promise.resolve(p).then(boot);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
