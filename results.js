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
      '</button>' +
      (hint ? '<p class="ny-result-hint">' + hint + '</p>' : '');
    var btn = $('.ny-results-btn', wrap);
    btn.addEventListener('click', function () { openTheater(); });
    return wrap;
  }

  /* ================== экран «Сутки тишины» ================== */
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
        '<div class="ny-q-flake" aria-hidden="true">❄</div>' +
        '<div class="ny-q-overline">Новогодний розыгрыш · 2027</div>' +
        '<h1 id="nyQuietTitle">Сутки тишины</h1>' +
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
          '<video class="ny-video" id="nyVideo" playsinline preload="metadata" poster="' + POSTER_URL + '"></video>' +
          '<div class="ny-pause-veil" id="nyPauseVeil" aria-hidden="true"><span>▶</span></div>' +
        '</div>' +
        '<p class="ny-stage-hint">Нажми на видео — пауза · Esc — закрыть</p>' +
      '</div>' +
      '<div class="ny-board" id="nyBoard">' +
        '<div class="ny-board-lights" id="nyBoardLights" aria-hidden="true"></div>' +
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
    return '<article class="ny-card ' + cls + '" style="--i:' + i + '" aria-label="' + place + ' — ' + name + '">' +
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
