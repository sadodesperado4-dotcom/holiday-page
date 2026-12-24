/* ============================================================
   draw.js — «Новогодний автомат с шариками»
   Эфир розыгрыша: помощница Деда Мороза крутит ручку автомата,
   достаёт выпавший шарик с именем и ставит его на пьедестал.
   Три раунда — три места. Затем протокол, который остаётся навсегда.

   Режимы (по config.js):
     quietFrom — экран «сутки тишины» с отсчётом до итогов
     drawAt    — с этого часа на сайте появляется кнопка «Результаты»;
                 анимация запускается ТОЛЬКО по нажатию кнопки
     drawOrder — готовый порядок участников: [1 место, 2 место, 3 место, ...]
   Превью: ?draw=now [&n=12], ?quiet=now, ?results=now
   ============================================================ */
(function () {
  'use strict';

  var CFG = window.RaffleConfig || {};
  var ENDPOINT = '', QUIET_FROM = NaN, DRAW_AT = NaN, TEST_NAMES = [], DRAW_ORDER = null;
  function applyConfig() {
    CFG = window.RaffleConfig || {};
    ENDPOINT = CFG.endpoint || '';
    QUIET_FROM = CFG.quietFrom ? Date.parse(CFG.quietFrom) : NaN;
    DRAW_AT = CFG.drawAt ? Date.parse(CFG.drawAt) : NaN;
    TEST_NAMES = CFG.raceTestNames || ['Аня', 'Боря', 'Вера', 'Гоша', 'Дима', 'Ева'];
    DRAW_ORDER = (CFG.drawOrder && CFG.drawOrder.length >= 3) ? CFG.drawOrder.slice() : null;
  }
  applyConfig();

  // Свежий config.js в обход кэша браузера/CDN (важно в день итогов)
  function withFreshConfig(cb) {
    if (typeof fetch !== 'function') { cb(); return; }
    fetch('config.js?ts=' + Date.now(), { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.text() : ''; })
      .then(function (txt) {
        if (txt && txt.indexOf('RaffleConfig') >= 0) {
          try { (new Function('window', txt))(window); } catch (e) {}
        }
        applyConfig();
        cb();
      })
      .catch(function () { cb(); });
  }

  var QS = new URLSearchParams(location.search);
  var FORCE = QS.get('draw') === 'now' || QS.get('race') === 'now';
  var N_FORCE = parseInt(QS.get('n') || '', 10);

  /* ================= геометрия сцены (доли от картинки автомата) ================= */
  var M = {
    sphereCX: 0.50, sphereCY: 0.295, sphereR: 0.225,  // стеклянная сфера
    chuteX: 0.50, chuteY: 0.735,                       // лоток
    knobX: 0.725, knobY: 0.585                         // ручка
  };

  var PALETTE = ['#e63946', '#f4a261', '#2a9d8f', '#457b9d', '#9d4edd',
    '#ff006e', '#06d6a0', '#ffb703', '#fb5607', '#8338ec',
    '#3a86ff', '#ef476f', '#118ab2', '#e76f51', '#7b2cbf',
    '#1d3557', '#f72585'];

  /* ================= утилиты ================= */
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function smooth(t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }
  function easeOut(t) { t = clamp(t, 0, 1); return 1 - (1 - t) * (1 - t); }
  function easeIn(t) { t = clamp(t, 0, 1); return t * t; }
  function easeInOut(t) { t = clamp(t, 0, 1); return t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }
  function backOut(t) { t = clamp(t, 0, 1); var c = 1.70158; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); }
  function hash(s) { var h = 2166136261; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function rng(seed) { var a = seed >>> 0; return function () { a |= 0; a = a + 0x6D2B79F5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

  /* ================= состояние ================= */
  var cv, ctx, W, H, DPR;
  var img = { hall: null, machine: null, helper: null };
  var scene = {};            // вычисленные экранные координаты
  var balls = [];            // шарики в сфере
  var order = [];            // финишный порядок участников
  var results = [];          // трое победителей
  var particles = [];
  var sparkles = [];
  var flakes = [];
  var t = 0, t0 = 0, running = false, runId = 0, lastFrame = 0;

  // раунд
  var round = 0;             // 0..2
  var phase = 'idle';        // idle|title|spin|pour|take|carry|place|final
  var phaseT = 0;
  var activeBall = null;     // шарик, который сейчас в игре
  var placed = [];           // поставленные шарики: {ball, rank}
  var starting = false;      // защита от повторного запуска эфира

  var helper = { x: 0, y: 0, s: 1, lean: 0, bob: 0, walking: 0, face: 1, jump: 0, jumpV: 0 };
  var knob = { rot: 0, spin: 0 };
  var machine = { shake: 0, glow: 0 };
  var podiumRise = 0;
  var cam = { z: 1, punch: 0, shake: 0 };
  var drama = 0;             // затемнение сцены перед выпадением
  var flash = null;          // вспышка при постановке шарика
  var bokeh = [];            // тёплые боке в глубине зала
  var fgFlakes = [];         // крупные размытые снежинки на переднем плане

  var root, elCount, elBanner, elProto, elSkip, elMute, elTitle, elHint, elRound, elRoundT, elRoundD;
  var titleTimers = [];
  function clearTitleTimers() {
    for (var i = 0; i < titleTimers.length; i++) clearTimeout(titleTimers[i]);
    titleTimers = [];
  }

  /* ================= звук ================= */
  var Music = {
    ctx: null, master: null, playing: false, step: 0, nextT: 0, timer: null, bpm: 108,
    muted: (function () { try { return localStorage.getItem('drawMute') === '1'; } catch (e) { return false; } })(),
    init: function () {
      if (this.ctx) return;
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : .7;
      this.master.connect(this.ctx.destination);
    },
    resume: function (cb) {
      this.init();
      if (!this.ctx) { if (cb) cb(false); return; }
      var self = this;
      this.ctx.resume().then(function () { if (cb) cb(self.ctx.state === 'running'); })
        .catch(function () { if (cb) cb(false); });
    },
    start: function () {
      var self = this;
      this.resume(function (ok) {
        if (!ok) return;
        if (self.playing) return;
        self.playing = true; self.step = 0;
        self.nextT = self.ctx.currentTime + .1;
        self.timer = setInterval(function () { self.sched(); }, 30);
      });
    },
    stop: function () { this.playing = false; clearInterval(this.timer); },
    toggle: function () {
      this.muted = !this.muted;
      try { localStorage.setItem('drawMute', this.muted ? '1' : '0'); } catch (e) {}
      if (this.master) this.master.gain.value = this.muted ? 0 : .7;
    },
    sched: function () {
      var stepDur = 60 / this.bpm / 2;
      while (this.nextT < this.ctx.currentTime + .15) {
        this.voice(this.step, this.nextT, stepDur);
        this.step++; this.nextT += stepDur;
      }
    },
    env: function (node, tt, a, d, peak) {
      var g = this.ctx.createGain();
      g.gain.setValueAtTime(0, tt);
      g.gain.linearRampToValueAtTime(peak, tt + a);
      g.gain.exponentialRampToValueAtTime(.0001, tt + a + d);
      node.connect(g); g.connect(this.master);
      return g;
    },
    // мягкий "колокольчик" — основа новогодней темы
    bell: function (tt, f, vol, dur) {
      if (!this.ctx) return;
      var self = this;
      [1, 2.01, 3.1].forEach(function (m, i) {
        var o = self.ctx.createOscillator(); o.type = 'sine';
        o.frequency.value = f * m;
        self.env(o, tt, .004, (dur || .9) / (i * 1.6 + 1), (vol || .18) / (i * 1.8 + 1));
        o.start(tt); o.stop(tt + (dur || .9) + .1);
      });
    },
    click: function (tt) {
      if (!this.ctx) return;
      var o = this.ctx.createOscillator(); o.type = 'triangle';
      o.frequency.setValueAtTime(900, tt);
      o.frequency.exponentialRampToValueAtTime(320, tt + .05);
      this.env(o, tt, .002, .07, .12);
      o.start(tt); o.stop(tt + .12);
    },
    rattle: function (tt) { // шорох шариков
      if (!this.ctx) return;
      var len = .09, sr = this.ctx.sampleRate;
      var buf = this.ctx.createBuffer(1, Math.floor(sr * len), sr);
      var d = buf.getChannelData(0);
      for (var i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
      var src = this.ctx.createBufferSource(); src.buffer = buf;
      var bp = this.ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2400; bp.Q.value = 1.2;
      src.connect(bp);
      this.env(bp, tt, .005, .08, .05);
      src.start(tt); src.stop(tt + .12);
    },
    // низкий барабан — основа драматической паузы
    drum: function (tt, vol) {
      if (!this.ctx) return;
      var o = this.ctx.createOscillator(); o.type = 'sine';
      o.frequency.setValueAtTime(150, tt);
      o.frequency.exponentialRampToValueAtTime(46, tt + .13);
      this.env(o, tt, .003, .17, .30 * (vol || 1));
      o.start(tt); o.stop(tt + .24);
      // щелчок палочки
      var n = this.ctx.createOscillator(); n.type = 'triangle';
      n.frequency.value = 1800;
      this.env(n, tt, .001, .02, .05 * (vol || 1));
      n.start(tt); n.stop(tt + .03);
    },
    // барабанная дробь с ускорением и крещендо
    drumroll: function (tt, dur) {
      if (!this.ctx) return;
      var n = 22;
      for (var i = 0; i < n; i++) {
        var u = i / (n - 1);
        this.drum(tt + dur * Math.pow(u, 1.3), .22 + .78 * u);
      }
    },
    // нарастающий «взлёт» перед вспышкой
    riser: function (tt, dur) {
      if (!this.ctx) return;
      var o = this.ctx.createOscillator(); o.type = 'sawtooth';
      o.frequency.setValueAtTime(140, tt);
      o.frequency.exponentialRampToValueAtTime(760, tt + dur);
      var lp = this.ctx.createBiquadFilter(); lp.type = 'lowpass';
      lp.frequency.setValueAtTime(500, tt);
      lp.frequency.exponentialRampToValueAtTime(3200, tt + dur);
      o.connect(lp);
      var g = this.ctx.createGain();
      g.gain.setValueAtTime(.0001, tt);
      g.gain.exponentialRampToValueAtTime(.13, tt + dur * .92);
      g.gain.exponentialRampToValueAtTime(.0001, tt + dur + .12);
      lp.connect(g); g.connect(this.master);
      o.start(tt); o.stop(tt + dur + .2);
    },
    pluck: function (tt, f, vol) {
      if (!this.ctx) return;
      var o = this.ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = f;
      var o2 = this.ctx.createOscillator(); o2.type = 'sine'; o2.frequency.value = f * 2;
      var lp = this.ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2200;
      o.connect(lp); o2.connect(lp);
      this.env(lp, tt, .005, .35, vol || .1);
      o.start(tt); o.stop(tt + .45); o2.start(tt); o2.stop(tt + .4);
    },
    // C – Am – F – G, спокойная праздничная тема
    voice: function (step, tt, dur) {
      var bar = Math.floor(step / 8) % 4;
      var s = step % 8;
      var roots = [261.63, 220.0, 174.61, 196.0];
      if (s === 0) this.pluck(tt, roots[bar] / 2, .09);
      if (s === 4) this.pluck(tt, roots[bar] / 2 * 1.5, .06);
      var mel = [[523, 587, 659, 587], [523, 440, 392, 440], [349, 392, 466, 523], [392, 466, 523, 587]];
      if (s % 2 === 0 && mel[bar][s / 2]) this.bell(tt, mel[bar][s / 2], .05, .5);
      if (s === 3 || s === 7) this.rattle(tt);
    }
  };

  /* ================= CSS и оверлей ================= */
  function injectCSS() {
    if (document.getElementById('drawCSS')) return;
    var css = `
#drawRoot{position:fixed;inset:0;z-index:99999;display:none;overflow:hidden;background:#081226;
  font-family:Manrope,'Segoe UI',sans-serif;color:#fff;user-select:none}
#drawRoot.on{display:block}
#drawRoot canvas{position:absolute;inset:0;width:100%;height:100%}
.dw-title{position:absolute;left:50%;top:3%;transform:translateX(-50%) translateY(-16px);opacity:0;
  text-align:center;transition:opacity .7s, transform .7s;pointer-events:none;width:min(90%,600px);
  background:rgba(6,12,30,.80);border:1.5px solid rgba(255,215,110,.5);border-radius:22px;
  padding:12px 22px 14px;backdrop-filter:blur(12px);box-shadow:0 16px 44px rgba(0,0,0,.5),0 0 40px rgba(255,215,110,.15)}
.dw-title.show{opacity:1;transform:translateX(-50%) translateY(0)}
.dw-title h1{margin:0;font-family:Unbounded,sans-serif;font-size:clamp(22px,4.6vw,42px);
  background:linear-gradient(180deg,#fff,#ffd76e);-webkit-background-clip:text;background-clip:text;color:transparent;
  filter:drop-shadow(0 3px 14px rgba(255,215,110,.6)) drop-shadow(0 2px 4px rgba(0,0,0,.7))}
.dw-title p{margin:8px 0 0;font-size:clamp(12px,2.4vw,16px);color:#d6e4ff}
.dw-banner{position:absolute;left:50%;top:13%;transform:translateX(-50%) scale(.8);opacity:0;
  font-family:Unbounded,sans-serif;font-size:clamp(18px,4vw,32px);font-weight:800;color:#ffd76e;
  background:rgba(8,16,36,.55);border:1px solid rgba(255,215,110,.3);border-radius:18px;
  padding:10px 24px;backdrop-filter:blur(8px);box-shadow:0 12px 34px rgba(0,0,0,.38);
  text-shadow:0 0 26px rgba(255,215,110,.8),0 2px 6px rgba(0,0,0,.6);pointer-events:none;
  transition:opacity .5s, transform .6s cubic-bezier(.2,.9,.3,1.5);
  width:max-content;max-width:min(92%,720px);z-index:4;text-align:center;overflow-wrap:anywhere}
.dw-banner.show{opacity:1;transform:translateX(-50%) scale(1)}
.dw-round{position:absolute;left:calc(14px + env(safe-area-inset-left,0px));top:calc(14px + env(safe-area-inset-top,0px));
  z-index:5;display:flex;flex-direction:column;gap:7px;
  background:rgba(6,12,30,.55);border:1px solid rgba(255,215,110,.32);border-radius:14px;
  padding:9px 13px 10px;backdrop-filter:blur(8px);opacity:0;transform:translateY(-8px);
  transition:opacity .5s,transform .5s;pointer-events:none}
.dw-round.show{opacity:1;transform:none}
.dw-round .rd-t{font-size:10.5px;letter-spacing:.13em;text-transform:uppercase;color:#ffd76e;font-weight:800}
.dw-round .rd-t b{color:#fff;letter-spacing:.02em}
.dw-round .rd-d{display:flex;gap:5px}
.dw-round .rd-d i{width:22px;height:3px;border-radius:99px;background:rgba(255,255,255,.18);transition:.4s}
.dw-round .rd-d i.on{background:linear-gradient(90deg,#ffd76e,#ffb703);box-shadow:0 0 10px rgba(255,215,110,.7)}
.dw-hint{position:absolute;left:50%;bottom:calc(4% + env(safe-area-inset-bottom,0px));transform:translateX(-50%);z-index:4;
  font-size:13px;color:#c8d8f6;background:rgba(8,18,38,.55);border:1px solid rgba(255,255,255,.16);
  padding:7px 16px;border-radius:999px;backdrop-filter:blur(6px);opacity:0;transition:opacity .5s;pointer-events:none}
.dw-hint.show{opacity:1}
.dw-mute{position:absolute;right:calc(14px + env(safe-area-inset-right,0px));top:calc(14px + env(safe-area-inset-top,0px));z-index:5;width:42px;height:42px;border-radius:50%;
  background:rgba(8,18,38,.6);border:1px solid rgba(255,255,255,.22);font-size:17px;cursor:pointer;
  backdrop-filter:blur(6px);line-height:1;transition:.2s}
.dw-mute:hover{background:rgba(8,18,38,.9)}
.dw-mute.ask{border-color:rgba(255,215,110,.8);animation:mutePulse 1.9s ease-out infinite}
@keyframes mutePulse{0%{box-shadow:0 0 0 0 rgba(255,215,110,.5)}75%{box-shadow:0 0 0 13px rgba(255,215,110,0)}100%{box-shadow:0 0 0 0 rgba(255,215,110,0)}}
.dw-skip{position:absolute;right:calc(14px + env(safe-area-inset-right,0px));bottom:calc(14px + env(safe-area-inset-bottom,0px));z-index:5;background:rgba(8,18,38,.55);
  border:1px solid rgba(255,255,255,.2);color:#c8d8f6;border-radius:999px;padding:7px 14px;font-size:13px;
  cursor:pointer;backdrop-filter:blur(6px);transition:.2s}
.dw-skip:hover{background:rgba(8,18,38,.9);color:#fff}
.dw-proto{position:absolute;inset:0;z-index:8;display:flex;align-items:center;justify-content:center;
  background:rgba(4,8,22,.74);backdrop-filter:blur(10px);opacity:0;pointer-events:none;transition:opacity .8s}
.dw-proto.show{opacity:1;pointer-events:auto}
.dw-card{width:min(460px,92%);background:linear-gradient(165deg,#fffdf6,#eaf3ff);border:2px solid #ffd76e;
  border-radius:28px;padding:26px 24px 22px;color:#132143;text-align:center;
  box-shadow:0 30px 90px rgba(0,0,0,.6),0 0 60px rgba(255,215,110,.2);
  transform:translateY(34px) scale(.96);transition:transform .8s cubic-bezier(.2,.9,.3,1.15)}
.dw-proto.show .dw-card{transform:translateY(0) scale(1)}
.dw-card h2{margin:0 0 4px;font-family:Unbounded,sans-serif;font-size:clamp(19px,4.4vw,26px)}
.dw-card .sub{margin:0 0 16px;font-size:13px;color:#5f7099}
.dw-row{display:flex;align-items:center;gap:12px;background:#fff;border:1.5px solid #dbe6f7;
  border-radius:16px;padding:11px 14px;margin-bottom:9px;font-weight:800;font-size:16px;color:#132143}
.dw-row .med{font-size:23px}
.dw-row .nm{flex:1;min-width:0;text-align:left;overflow-wrap:anywhere;line-height:1.2}
.dw-row .pl{font-size:11px;font-weight:800;color:#8595bd;text-transform:uppercase;letter-spacing:.09em}
.dw-row.g1{border-color:#ffd76e;background:#fffaea;box-shadow:0 6px 22px rgba(255,215,110,.4)}
.dw-row.g2{border-color:#cfd9ea}
.dw-row.g3{border-color:#e8c9a6}
.dw-again{margin-top:12px;background:linear-gradient(180deg,#e63946,#b5172c);color:#fff;border:none;
  border-radius:999px;padding:12px 26px;font-size:15px;font-weight:800;cursor:pointer;
  box-shadow:0 8px 24px rgba(230,57,70,.4);transition:.2s}
.dw-again:hover{filter:brightness(1.1)}
.dw-close{display:block;margin:12px auto 0;background:none;border:none;color:#8595bd;font-size:12.5px;
  font-weight:700;cursor:pointer;text-decoration:underline;text-underline-offset:3px}
.dw-close:hover{color:#5f7099}
.dw-note{margin-top:10px;font-size:11.5px;color:#8595bd}
#quietRoot{position:fixed;inset:0;z-index:99998;display:none;background:
  radial-gradient(1100px 640px at 50% -12%,#1c3c7e 0%,#0b1733 55%,#060b1e 100%);
  font-family:Manrope,sans-serif;color:#fff;overflow:hidden;align-items:center;justify-content:center}
#quietRoot.on{display:flex}
.qr-card{position:relative;z-index:2;text-align:center;padding:24px;width:min(560px,94%)}
.qr-card .flutter{font-size:44px;display:inline-block;animation:qrSpin 8s linear infinite}
@keyframes qrSpin{to{transform:rotate(360deg)}}
.qr-card h1{font-family:Unbounded,sans-serif;font-size:clamp(23px,5.2vw,38px);margin:12px 0 6px;
  background:linear-gradient(180deg,#fff,#ffd76e);-webkit-background-clip:text;background-clip:text;color:transparent}
.qr-card .sub{color:#b3c7f2;font-size:clamp(13px,2.9vw,16px);margin-bottom:24px}
.qr-clock{display:flex;justify-content:center;gap:10px;margin-bottom:20px;flex-wrap:wrap}
.qr-u{background:rgba(255,255,255,.07);border:1.5px solid rgba(255,215,110,.45);border-radius:18px;
  padding:12px 8px;min-width:76px;backdrop-filter:blur(6px)}
.qr-u .v{font-family:Unbounded,sans-serif;font-size:clamp(28px,6.6vw,44px);font-weight:800;color:#ffd76e;line-height:1}
.qr-u .l{font-size:10.5px;letter-spacing:.14em;text-transform:uppercase;color:#b3c7f2;margin-top:6px}
.qr-note{font-size:13px;color:#93aad9}
.qr-snow{position:absolute;inset:0;pointer-events:none}
@media (max-width:560px){
  .dw-title{top:72px;padding:10px 14px 12px;border-radius:18px}
  .dw-title h1{font-size:clamp(19px,6vw,30px);line-height:1.08}
  .dw-title p{font-size:12px;margin-top:6px}
  .dw-banner{top:23%;font-size:clamp(16px,5.4vw,24px);white-space:normal;width:92%;padding:9px 14px}
  .dw-round{left:10px;top:10px;padding:8px 11px 9px}
  .dw-hint{bottom:21%;left:7%;transform:none;font-size:12px;padding:6px 12px}
  .dw-skip{top:14px;right:64px;width:42px;height:42px;padding:0;border-radius:50%;font-size:0;line-height:42px}
  .dw-skip::before{content:'⏭';font-size:17px}
  .dw-proto .dw-card{padding:20px 16px 18px;border-radius:22px}
}
`;
    var st = document.createElement('style');
    st.id = 'drawCSS'; st.textContent = css;
    document.head.appendChild(st);
  }

  function buildOverlay() {
    if (document.getElementById('drawRoot')) return;
    root = document.createElement('div');
    root.id = 'drawRoot';
    root.innerHTML =
      '<canvas id="drawCv"></canvas>' +
      '<div class="dw-title" id="dwTitle"><h1>🎁 НОВОГОДНИЙ РОЗЫГРЫШ 🎁</h1><p id="dwSub"></p></div>' +
      '<div class="dw-banner" id="dwBanner"></div>' +
      '<div class="dw-round" id="dwRound"><div class="rd-t" id="dwRoundT">Раунд <b>1</b> из 3</div>' +
      '<div class="rd-d" id="dwRoundD"><i></i><i></i><i></i></div></div>' +
      '<div class="dw-hint" id="dwHint"></div>' +
      '<button class="dw-mute" id="dwMute">🔊</button>' +
      '<button class="dw-skip" id="dwSkip">⏭ Пропустить</button>' +
      '<div class="dw-proto" id="dwProto"><div class="dw-card">' +
      '<h2>🏆 Протокол розыгрыша</h2><p class="sub">Три шарика первыми легли на пьедестал</p>' +
      '<div id="dwRows"></div>' +
      '<button class="dw-again" id="dwAgain">↻ Смотреть ещё раз</button>' +
      '<button class="dw-close" id="dwClose">Вернуться на страницу</button>' +
      '<p class="dw-note">Порядок определён случайным образом в условленный час</p>' +
      '</div></div>';
    document.body.appendChild(root);
    elTitle = document.getElementById('dwTitle');
    elBanner = document.getElementById('dwBanner');
    elHint = document.getElementById('dwHint');
    elRound = document.getElementById('dwRound');
    elRoundT = document.getElementById('dwRoundT');
    elRoundD = document.getElementById('dwRoundD');
    elProto = document.getElementById('dwProto');
    elSkip = document.getElementById('dwSkip');
    elMute = document.getElementById('dwMute');

    elMute.addEventListener('click', function () {
      if (Music.muted) {
        Music.muted = false;
        try { localStorage.setItem('drawMute', '0'); } catch (e) {}
        if (Music.master) Music.master.gain.value = .7;
        Music.resume(function (ok) { if (ok) Music.start(); syncMute(); });
      } else {
        Music.toggle();
      }
      syncMute();
    });
    elMute.setAttribute('aria-label', 'Звук');
    syncMute();
    elSkip.addEventListener('click', function () { skipToEnd(); });
    document.getElementById('dwAgain').addEventListener('click', function () {
      elProto.classList.remove('show');
      startShow(order);
    });
    var closeBtn = document.getElementById('dwClose');
    if (closeBtn) closeBtn.addEventListener('click', function () {
      running = false;
      runId++;
      root.classList.remove('on');
      document.body.style.overflow = '';
      Music.stop();
      var rb = document.getElementById('resultsBtn');
      if (rb) rb.disabled = false;
    });
  }

  /* ================= звук: запуск по первому жесту ================= */
  function syncMute() {
    if (!elMute) return;
    var running = !!(Music.ctx && Music.ctx.state === 'running');
    elMute.textContent = Music.muted ? '🔇' : (running ? '🔊' : '🔔');
    elMute.setAttribute('aria-label', Music.muted ? 'Включить звук' : 'Выключить звук');
    elMute.title = Music.muted ? 'Включить звук' : 'Выключить звук';
    elMute.classList.toggle('ask', !Music.muted && !running);
  }

  function unlockAudio() {
    if (Music.muted) { syncMute(); return; }
    Music.resume(function (ok) { if (ok) Music.start(); syncMute(); });
  }

  /* ================= загрузка картинок ================= */
  function loadImages(cb) {
    var list = [
      ['hall', 'art/hall.webp'],
      ['machine', 'art/machine.webp'],
      ['helper', 'art/helper.webp'],
      ['podium', 'art/podium.webp']
    ];
    var left = list.length;
    list.forEach(function (pair) {
      var im = new Image();
      im.onload = function () { img[pair[0]] = im; if (--left === 0) cb(); };
      im.onerror = function () { if (--left === 0) cb(); };
      im.src = pair[1];
    });
  }

  /* ================= раскладка сцены ================= */
  function layout() {
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth; H = window.innerHeight;
    cv = document.getElementById('drawCv');
    cv.width = W * DPR; cv.height = H * DPR;
    ctx = cv.getContext('2d');
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);

    var portrait = H > W * 1.1;
    var mh = portrait ? H * 0.38 : H * 0.66;
    var ratio = (img.machine && img.machine.width / img.machine.height) || (700 / 1050);
    var mw = mh * ratio;

    var mx = portrait ? W * 0.54 : W * 0.74;
    var my = portrait ? H * 0.53 : H * 0.495;

    scene.machine = { x: mx, y: my, w: mw, h: mh };
    scene.sphere = {
      x: mx + (M.sphereCX - 0.5) * mw,
      y: my + (M.sphereCY - 0.5) * mh,
      r: M.sphereR * mh
    };
    scene.chute = { x: mx + (M.chuteX - 0.5) * mw, y: my + (M.chuteY - 0.5) * mh };
    scene.knob = { x: mx + (M.knobX - 0.5) * mw, y: my + (M.knobY - 0.5) * mh };

    var hh = portrait ? H * 0.22 : H * 0.46;
    var hr = (img.helper && img.helper.width / img.helper.height) || (620 / 930);
    helper.hw = hh * hr; helper.hh = hh;
    helper.baseX = portrait ? W * 0.83 : W * 0.52;
    helper.baseY = portrait ? H * 0.70 : H * 0.645;

    var pw = portrait ? W * 0.72 : W * 0.40;
    scene.podium = {
      x: portrait ? W * 0.46 : W * 0.205,
      y: portrait ? H * 0.965 : H * 0.915,
      w: pw, h: pw * 0.495
    };
    scene.portrait = portrait;
    window.__scene = scene; window.__pod = POD; window.__img = img;
  }

  /* ================= шарики ================= */
  function makeBalls(names) {
    balls = names.map(function (name, i) {
      var h = hash(name + i);
      return {
        name: name,
        color: PALETTE[h % PALETTE.length],
        r: 1,
        x: 0, y: 0, vx: 0, vy: 0,
        rot: (h % 360) * Math.PI / 180,
        slot: i
      };
    });
    // расставить внутри сферы
    var sp = scene.sphere, n = balls.length;
    var rr = clamp(sp.r * 0.80 / Math.sqrt(n), 7, 27);
    balls.forEach(function (b, i) {
      b.r = rr;
      var a = (i / n) * Math.PI * 2 + hash(b.name) % 100 / 100;
      var ring = 0.22 + 0.40 * ((i % 3) / 2);      // три «этажа» в сфере
      var rad = sp.r * ring;
      b.x = sp.x + Math.cos(a) * rad;
      b.y = sp.y + Math.sin(a) * rad * 0.62 + sp.r * 0.12;
      b.vx = 0; b.vy = 0;
    });
  }

  function stepBalls(dt, energize) {
    var sp = scene.sphere;
    var R = sp.r * 0.86;
    for (var i = 0; i < balls.length; i++) {
      var b = balls[i];
      if (b === activeBall || b.onPodium) continue;
      // гравитация
      b.vy += 640 * dt;
      if (energize > 0) {
        // вихрь: тангенциальная сила вокруг центра сферы
        var dx = b.x - sp.x, dy = b.y - sp.y;
        var d = Math.hypot(dx, dy) || 1;
        b.vx += (-dy / d) * 420 * energize * dt;
        b.vy += (dx / d) * 420 * energize * dt;
        // «поток воздуха» поднимает шары
        b.vy -= 520 * energize * dt;
        // турбулентность
        b.vx += (Math.random() - .5) * 900 * energize * dt;
        b.vy += (Math.random() - .5) * 900 * energize * dt;
      }
      b.x += b.vx * dt; b.y += b.vy * dt;
      b.vx *= (1 - 1.4 * dt); b.vy *= (1 - 1.4 * dt);
      b.rot += b.vx / Math.max(8, b.r) * dt;
      // стенка сферы
      var dx = b.x - sp.x, dy = b.y - sp.y;
      var d = Math.hypot(dx, dy);
      var lim = R - b.r * 0.55;
      if (d > lim) {
        var nx = dx / (d || 1), ny = dy / (d || 1);
        b.x = sp.x + nx * lim; b.y = sp.y + ny * lim;
        var vn = b.vx * nx + b.vy * ny;
        b.vx -= 1.5 * vn * nx; b.vy -= 1.5 * vn * ny;
        b.vx *= .82; b.vy *= .82;
      }
    }
    // столкновения
    for (var a = 0; a < balls.length; a++) {
      for (var c = a + 1; c < balls.length; c++) {
        var A = balls[a], B = balls[c];
        if (A === activeBall || B === activeBall || A.onPodium || B.onPodium) continue;
        var ddx = B.x - A.x, ddy = B.y - A.y;
        var dd = Math.hypot(ddx, ddy);
        var min = A.r + B.r;
        if (dd > 0 && dd < min) {
          var ov = (min - dd) / dd * 0.5;
          A.x -= ddx * ov; A.y -= ddy * ov;
          B.x += ddx * ov; B.y += ddy * ov;
          var tx = ddx / dd, ty = ddy / dd;
          var rel = (B.vx - A.vx) * tx + (B.vy - A.vy) * ty;
          if (rel < 0) {
            A.vx += rel * tx * .6; A.vy += rel * ty * .6;
            B.vx -= rel * tx * .6; B.vy -= rel * ty * .6;
          }
        }
      }
    }
  }

  /* ================= частицы ================= */
  function spark(x, y, n, col, spd) {
    for (var i = 0; i < n; i++) {
      var a = Math.random() * Math.PI * 2, v = (spd || 120) * (.3 + Math.random());
      particles.push({
        x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40,
        r: 1.5 + Math.random() * 3, col: col || '#ffd76e',
        life: .7 + Math.random() * .8, age: 0
      });
    }
  }
  function confetti(x, y, n) {
    var cols = ['#ffd76e', '#e63946', '#4cc9f0', '#06d6a0', '#f72585', '#fff'];
    for (var i = 0; i < n; i++) {
      var a = Math.random() * Math.PI * 2, v = 160 + Math.random() * 220;
      particles.push({
        x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 120,
        w: 4 + Math.random() * 5, h: 6 + Math.random() * 7,
        rot: Math.random() * 6.3, vr: (Math.random() - .5) * 14,
        col: cols[Math.floor(Math.random() * cols.length)],
        life: 1.6 + Math.random() * 1.3, age: 0, kind: 'conf'
      });
    }
  }

  /* ================= слои: размытый фон, отражения, цветокор ================= */
  var bgLayer = null, gradeLayer = null;

  function buildLayers() {
    // фон: лёгкое размытие (глубина резкости) + виньетка + тёплый свет
    bgLayer = document.createElement('canvas');
    bgLayer.width = W; bgLayer.height = H;
    var b = bgLayer.getContext('2d');
    if (img.hall) {
      var ir = img.hall.width / img.hall.height, cr = W / H;
      var dw, dh, dx, dy;
      if (cr > ir) { dw = W; dh = W / ir; dx = 0; dy = (H - dh) / 2; }
      else { dh = H; dw = H * ir; dy = 0; dx = (W - dw) / 2; }
      b.filter = 'blur(1.6px) saturate(1.04)';
      b.drawImage(img.hall, dx, dy, dw, dh);
      b.filter = 'none';
      // тёплый свет от ёлки (слева) и от окна (справа)
      var warm = b.createRadialGradient(W * .12, H * .40, 10, W * .12, H * .40, W * .62);
      warm.addColorStop(0, 'rgba(255,190,90,.20)');
      warm.addColorStop(.5, 'rgba(255,170,80,.06)');
      warm.addColorStop(1, 'rgba(255,170,80,0)');
      b.fillStyle = warm; b.fillRect(0, 0, W, H);
      var cold = b.createRadialGradient(W * .88, H * .30, 10, W * .88, H * .30, W * .55);
      cold.addColorStop(0, 'rgba(120,200,255,.16)');
      cold.addColorStop(1, 'rgba(120,200,255,0)');
      b.fillStyle = cold; b.fillRect(0, 0, W, H);
      // виньетка
      var vg = b.createRadialGradient(W / 2, H * .45, Math.min(W, H) * .28, W / 2, H * .5, Math.max(W, H) * .80);
      vg.addColorStop(0, 'rgba(0,0,0,0)');
      vg.addColorStop(.65, 'rgba(2,6,20,.20)');
      vg.addColorStop(1, 'rgba(2,6,20,.66)');
      b.fillStyle = vg; b.fillRect(0, 0, W, H);
    }
    // тёплый грейд поверх всей сцены (мягкий, чтобы объекты «сели» в свет)
    gradeLayer = document.createElement('canvas');
    gradeLayer.width = W; gradeLayer.height = H;
    var g = gradeLayer.getContext('2d');
    g.fillStyle = 'rgba(255,196,120,.07)';
    g.fillRect(0, 0, W, H);
    var pool = g.createRadialGradient(scene.machine.x, scene.machine.y + scene.machine.h * .45, 10,
      scene.machine.x, scene.machine.y + scene.machine.h * .45, scene.machine.w * 1.4);
    pool.addColorStop(0, 'rgba(255,225,160,.16)');
    pool.addColorStop(1, 'rgba(255,225,160,0)');
    g.fillStyle = pool; g.fillRect(0, 0, W, H);
  }

  function drawReflection(imgObj, cx, cy, w, h, floorY, alpha) {
    if (!imgObj || !isFinite(cx) || !isFinite(cy) || !isFinite(w) || !isFinite(h) || !isFinite(floorY)) return;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, floorY, W, H - floorY);
    ctx.clip();
    ctx.globalAlpha = alpha;
    ctx.translate(0, floorY * 2);
    ctx.scale(1, -1);
    ctx.drawImage(imgObj, cx - w / 2, cy - h / 2, w, h);
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  function drawFloorContact(cx, cy, w, alpha) {
    if (!isFinite(cx) || !isFinite(cy) || !isFinite(w) || w <= 0) return;
    var g = ctx.createRadialGradient(cx, cy, 2, cx, cy, w);
    g.addColorStop(0, 'rgba(0,0,0,' + alpha + ')');
    g.addColorStop(.55, 'rgba(0,0,0,' + (alpha * .5) + ')');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.ellipse(cx, cy, w, w * .18, 0, 0, 6.3); ctx.fill();
  }

  /* ================= сцена: рисование ================= */
  function camApply() {
    var fx = W * .5, fy = H * .52;
    ctx.translate(fx + Math.sin(t * 62) * cam.shake * 5, fy + Math.cos(t * 71) * cam.shake * 4);
    ctx.scale(cam.z, cam.z);
    ctx.translate(-fx, -fy);
  }

  // объёмные лучи из окна
  function drawRays() {    var k = .5 + .5 * Math.sin(t * .35);
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    for (var i = 0; i < 2; i++) {
      ctx.save();
      ctx.translate(W * .93, -H * .06);
      ctx.rotate(.62 + i * .13 + Math.sin(t * .21 + i) * .012);
      var g = ctx.createLinearGradient(0, 0, 0, H * 1.5);
      g.addColorStop(0, 'rgba(150,215,255,' + ((.13 - i * .05) * (.6 + .4 * k)) + ')');
      g.addColorStop(.55, 'rgba(120,190,255,' + ((.06 - i * .025) * k) + ')');
      g.addColorStop(1, 'rgba(120,190,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(-W * .03, 0); ctx.lineTo(W * .09, 0);
      ctx.lineTo(W * .62, H * 1.5); ctx.lineTo(-W * .34, H * 1.5);
      ctx.closePath(); ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  // тёплые боке в глубине — мягкая жизнь фона
  function drawBokeh() {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    for (var i = 0; i < bokeh.length; i++) {
      var o = bokeh[i];
      var tw = .75 + .25 * Math.sin(t * .9 + o.ph);
      var g = ctx.createRadialGradient(o.x, o.y, 0, o.x, o.y, o.r);
      g.addColorStop(0, 'rgba(255,226,170,' + (o.a * tw) + ')');
      g.addColorStop(.55, 'rgba(255,208,140,' + (o.a * .45 * tw) + ')');
      g.addColorStop(1, 'rgba(255,200,120,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(o.x, o.y, o.r, 0, 6.3); ctx.fill();
    }
    ctx.restore();
  }

  // крупные размытые снежинки перед сценой — глубина кадра
  function drawForeSnow() {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    for (var i = 0; i < fgFlakes.length; i++) {
      var f = fgFlakes[i];
      var g = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, f.r);
      g.addColorStop(0, 'rgba(255,255,255,' + f.a + ')');
      g.addColorStop(.55, 'rgba(235,245,255,' + (f.a * .55) + ')');
      g.addColorStop(1, 'rgba(225,240,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, 6.3); ctx.fill();
    }
    ctx.restore();
  }

  // затемнение сцены и золотой ореол вокруг сферы в момент интриги
  function drawDrama() {
    if (drama < .004) return;
    var sp = scene.sphere;
    var g = ctx.createRadialGradient(sp.x, sp.y, sp.r * .5, sp.x, sp.y, Math.max(W, H) * .78);
    g.addColorStop(0, 'rgba(4,10,28,0)');
    g.addColorStop(.32, 'rgba(4,10,28,' + (.16 * drama) + ')');
    g.addColorStop(1, 'rgba(2,6,18,' + (.66 * drama) + ')');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);

    var gl = ctx.createRadialGradient(sp.x, sp.y, sp.r * .86, sp.x, sp.y, sp.r * 1.7);
    gl.addColorStop(0, 'rgba(255,216,150,' + (.24 * drama) + ')');
    gl.addColorStop(1, 'rgba(255,216,150,0)');
    ctx.fillStyle = gl;
    ctx.beginPath(); ctx.arc(sp.x, sp.y, sp.r * 1.7, 0, 6.3); ctx.fill();
  }

  // вспышка и световой столб над ступенью при постановке шарика
  function drawFlash() {
    if (!flash) return;
    var u = clamp(flash.t / .8, 0, 1);
    var a = Math.pow(1 - u, 2);
    var rad = flash.r * (1 + u * 1.8);
    var g = ctx.createRadialGradient(flash.x, flash.y, 2, flash.x, flash.y, rad);
    g.addColorStop(0, 'rgba(255,252,236,' + (.98 * a) + ')');
    g.addColorStop(.35, 'rgba(255,226,150,' + (.52 * a) + ')');
    g.addColorStop(1, 'rgba(255,200,110,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(flash.x, flash.y, rad, 0, 6.3); ctx.fill();

    var bh = H * .34 * (1 - u * .45);
    var lg = ctx.createLinearGradient(flash.x, flash.y - bh, flash.x, flash.y);
    lg.addColorStop(0, 'rgba(255,238,180,0)');
    lg.addColorStop(.72, 'rgba(255,232,160,' + (.16 * a) + ')');
    lg.addColorStop(1, 'rgba(255,235,170,' + (.42 * a) + ')');
    ctx.fillStyle = lg;
    ctx.beginPath();
    ctx.moveTo(flash.x - flash.r * .11, flash.y);
    ctx.lineTo(flash.x - flash.r * .34, flash.y - bh);
    ctx.lineTo(flash.x + flash.r * .34, flash.y - bh);
    ctx.lineTo(flash.x + flash.r * .11, flash.y);
    ctx.closePath(); ctx.fill();
  }

  function drawScene() {
    ctx.clearRect(0, 0, W, H);

    if (bgLayer) ctx.drawImage(bgLayer, 0, 0, W, H);
    else { ctx.fillStyle = '#0b1733'; ctx.fillRect(0, 0, W, H); }

    drawRays();
    drawBokeh();

    ctx.save();
    camApply();

    // пол: линия, на которой стоят объекты (низ автомата)
    var floorY = scene.machine.y + scene.machine.h * .5;
    var helperFeet = helper.y + helper.hh * .5;

    // отражения на лакированном полу
    drawReflection(img.machine, scene.machine.x, scene.machine.y, scene.machine.w, scene.machine.h, floorY, .10);
    drawReflection(img.helper, helper.x, helper.y, helper.hw, helper.hh, helperFeet, .07);

    // контактные тени
    drawFloorContact(scene.machine.x, floorY + 6, scene.machine.w * .44, .26);
    drawFloorContact(helper.x, helperFeet + 2, helper.hw * .24, .20);

    drawPodium();
    drawMachine();
    drawHelper();
    // шарик в руках/в полёте — поверх помощницы и пьедестала, чтобы был виден
    if (activeBall && !activeBall.inSphere && !activeBall.hidden) { drawTrail(activeBall); drawBall(activeBall); }
    placed.forEach(function (item) {
      var fb = item.ball;
      if (!fb || fb.flyT === undefined) return;
      if (item.glow > 0) {
        var gr2 = ctx.createRadialGradient(fb.x, fb.y, fb.r * .4, fb.x, fb.y, fb.r * 3.0);
        gr2.addColorStop(0, 'rgba(255,226,150,' + (.34 * item.glow) + ')');
        gr2.addColorStop(1, 'rgba(255,226,150,0)');
        ctx.fillStyle = gr2;
        ctx.beginPath(); ctx.arc(fb.x, fb.y, fb.r * 3.0, 0, 6.3); ctx.fill();
      }
      drawTrail(fb); drawBall(fb);
    });
    drawParticles();
    drawFlakes();
    drawForeSnow();
    drawFlash();
    ctx.restore();

    drawDrama();

    // тёплый световой слой поверх — связывает объекты с фоном
    if (gradeLayer) {
      ctx.save();
      ctx.globalCompositeOperation = 'soft-light';
      ctx.globalAlpha = .85;
      ctx.drawImage(gradeLayer, 0, 0, W, H);
      ctx.restore();
    }

    // мерцание гирлянд: лёгкие тёплые всполохи по краям
    var flick = .05 + Math.sin(t * 1.3) * .02;
    var gl = ctx.createLinearGradient(0, 0, 0, H * .45);
    gl.addColorStop(0, 'rgba(255,214,140,' + flick + ')');
    gl.addColorStop(1, 'rgba(255,214,140,0)');
    ctx.fillStyle = gl; ctx.fillRect(0, 0, W, H * .45);
  }

  function drawMachine() {
    var m = scene.machine;
    if (!img.machine) return;
    ctx.save();
    var sh = machine.shake;
    if (sh > 0) {
      ctx.translate(m.x + Math.sin(t * 60) * sh * 5, m.y + Math.cos(t * 71) * sh * 4);
    } else {
      ctx.translate(m.x, m.y);
    }
    // тень на полу
    ctx.save();
    ctx.globalAlpha = .38;
    ctx.fillStyle = '#000';
    ctx.beginPath();
    ctx.ellipse(0, m.h * .5 - m.h * .02, m.w * .42, m.w * .12, 0, 0, 6.3);
    ctx.fill();
    ctx.restore();

    // свечение при выпадении
    if (machine.glow > 0) {
      var gl = ctx.createRadialGradient(0, 0, m.w * .1, 0, 0, m.w * .9);
      gl.addColorStop(0, 'rgba(255,215,110,' + (machine.glow * .5) + ')');
      gl.addColorStop(1, 'rgba(255,215,110,0)');
      ctx.fillStyle = gl;
      ctx.beginPath(); ctx.arc(0, 0, m.w * .9, 0, 6.3); ctx.fill();
    }

    ctx.drawImage(img.machine, -m.w / 2, -m.h / 2, m.w, m.h);
    ctx.restore();

    // шарики внутри сферы: дальний слой → дымка стекла → ближний слой
    var sp = scene.sphere;
    ctx.save();
    ctx.beginPath(); ctx.arc(sp.x, sp.y + sp.r * .02, sp.r * .88, 0, 6.3); ctx.clip();
    var list = balls.filter(function (b) { return b !== activeBall && !b.onPodium; });
    var splitY = sp.y - sp.r * .04;
    var back = list.filter(function (b) { return b.y < splitY; });
    var front = list.filter(function (b) { return b.y >= splitY; });
    back.forEach(function (b) { drawBall(b, .55); });

    // стеклянная дымка между слоями — глубина
    var haze = ctx.createLinearGradient(0, sp.y - sp.r, 0, sp.y + sp.r);
    haze.addColorStop(0, 'rgba(200,230,255,.15)');
    haze.addColorStop(.55, 'rgba(150,200,255,.05)');
    haze.addColorStop(1, 'rgba(120,180,255,.02)');
    ctx.fillStyle = haze;
    ctx.beginPath(); ctx.arc(sp.x, sp.y, sp.r, 0, 6.3); ctx.fill();

    front.forEach(function (b) { drawBall(b); });
    if (activeBall && activeBall.inSphere && !activeBall.hidden) drawBall(activeBall);
    ctx.restore();

    // активный шарик вне сферы (лоток, рука) рисуется поверх сцены — см. drawScene

    // блик стекла поверх шариков — эффект объёма
    var gl2 = ctx.createRadialGradient(sp.x - sp.r * .35, sp.y - sp.r * .4, sp.r * .05,
      sp.x - sp.r * .2, sp.y - sp.r * .25, sp.r * 1.05);
    gl2.addColorStop(0, 'rgba(255,255,255,.55)');
    gl2.addColorStop(.25, 'rgba(255,255,255,.12)');
    gl2.addColorStop(.75, 'rgba(255,255,255,0)');
    ctx.fillStyle = gl2;
    ctx.beginPath(); ctx.arc(sp.x, sp.y, sp.r, 0, 6.3); ctx.fill();

    // френель: светящаяся кромка стекла
    var rim = ctx.createRadialGradient(sp.x, sp.y, sp.r * .70, sp.x, sp.y, sp.r);
    rim.addColorStop(0, 'rgba(220,240,255,0)');
    rim.addColorStop(.72, 'rgba(220,240,255,0)');
    rim.addColorStop(.90, 'rgba(210,235,255,.10)');
    rim.addColorStop(1, 'rgba(255,255,255,.24)');
    ctx.fillStyle = rim;
    ctx.beginPath(); ctx.arc(sp.x, sp.y, sp.r, 0, 6.3); ctx.fill();

    // свечение у ручки при вращении
    if (knob.spin > .05) {
      var k = scene.knob;
      var pulse = .5 + Math.sin(t * 14) * .5;
      var gl3 = ctx.createRadialGradient(k.x, k.y, 2, k.x, k.y, m.w * .22);
      gl3.addColorStop(0, 'rgba(255,230,140,' + (.45 * knob.spin * pulse) + ')');
      gl3.addColorStop(1, 'rgba(255,215,110,0)');
      ctx.fillStyle = gl3;
      ctx.beginPath(); ctx.arc(k.x, k.y, m.w * .22, 0, 6.3); ctx.fill();
    }
  }

  function drawKnob() {
    var k = scene.knob, m = scene.machine;
    var len = m.w * 0.20, rr = m.w * 0.035;
    ctx.save();
    ctx.translate(k.x, k.y);
    ctx.rotate(knob.rot);
    // ось
    ctx.fillStyle = '#c98f17';
    ctx.beginPath(); ctx.arc(0, 0, m.w * .055, 0, 6.3); ctx.fill();
    ctx.fillStyle = '#f2c14e';
    ctx.beginPath(); ctx.arc(0, 0, m.w * .036, 0, 6.3); ctx.fill();
    // рычаг
    ctx.strokeStyle = '#e8b53c'; ctx.lineWidth = m.w * .028; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(len, -len * .18); ctx.stroke();
    // набалдашник
    ctx.fillStyle = '#e63946';
    ctx.beginPath(); ctx.arc(len, -len * .18, rr * 1.5, 0, 6.3); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.5)';
    ctx.beginPath(); ctx.arc(len - rr * .5, -len * .18 - rr * .6, rr * .5, 0, 6.3); ctx.fill();
    ctx.restore();
  }

  function drawBall(b, dim) {
    var r = b.r;
    ctx.save();
    ctx.translate(b.x, b.y);
    var sq = b.squash || 0;
    if (sq > 0.01) ctx.scale(1 + sq * .28, 1 - sq * .34);

    // интрига: пульсирующее кольцо у шарика, который вот-вот выпадет
    if (b.stage === 'tease') {
      var pulse = 1 + Math.sin(t * 20) * .18;
      ctx.strokeStyle = 'rgba(255,215,110,.85)';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(0, 0, r * 1.45 * pulse, 0, 6.3); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,.5)';
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(0, 0, r * 1.75 * pulse, 0, 6.3); ctx.stroke();
    }

    // мягкая тень под шариком
    var shX = r * .16, shY = b.onPodium ? r * .82 : r * .42;
    var sh = ctx.createRadialGradient(shX, shY, r * .1, shX, shY, r * (b.onPodium ? 1.35 : 1.15));
    sh.addColorStop(0, 'rgba(0,0,0,' + (b.onPodium ? .42 : .30) + ')');
    sh.addColorStop(.6, 'rgba(0,0,0,' + (b.onPodium ? .18 : .12) + ')');
    sh.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = sh;
    ctx.beginPath(); ctx.ellipse(shX, shY, r * 1.05, r * (b.onPodium ? .42 : .62), 0, 0, 6.3); ctx.fill();

    // тело
    var g = ctx.createRadialGradient(-r * .38, -r * .44, r * .04, 0, r * .06, r * 1.04);
    g.addColorStop(0, shade(b.color, .40));
    g.addColorStop(.22, shade(b.color, .14));
    g.addColorStop(.62, b.color);
    g.addColorStop(.88, shade(b.color, -.24));
    g.addColorStop(1, shade(b.color, -.50));
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(0, 0, r, 0, 6.3); ctx.fill();

    // узор по поверхности (как у ёлочного шара) — вращается вместе с шариком
    ctx.save();
    ctx.beginPath(); ctx.arc(0, 0, r * .995, 0, 6.3); ctx.clip();
    ctx.rotate(b.rot || 0);
    var kind = (hash(b.name) >> 3) % 4;
    if (kind === 0) {
      // снежинки
      ctx.fillStyle = 'rgba(255,255,255,.5)';
      for (var i = 0; i < 3; i++) {
        var a = (i / 3) * 6.28 + .4;
        star(ctx, Math.cos(a) * r * .58, Math.sin(a) * r * .58, r * .16, 6, 'rgba(255,255,255,.40)');
      }
    } else if (kind === 1) {
      // диагональные полосы
      ctx.globalAlpha = .28;
      ctx.strokeStyle = '#fff'; ctx.lineWidth = r * .16;
      for (var k = -2; k <= 2; k++) {
        ctx.beginPath();
        ctx.moveTo(-r, k * r * .42 - r * .3);
        ctx.lineTo(r, k * r * .42 + r * .3);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    } else if (kind === 2) {
      // горошек
      ctx.fillStyle = 'rgba(255,255,255,.35)';
      for (var j = 0; j < 5; j++) {
        var aa = j * 1.6 + .3;
        ctx.beginPath(); ctx.arc(Math.cos(aa) * r * .55, Math.sin(aa) * r * .55, r * .11, 0, 6.3); ctx.fill();
      }
    } else {
      // золотая лента
      ctx.strokeStyle = 'rgba(255,220,130,.55)'; ctx.lineWidth = r * .1;
      ctx.beginPath(); ctx.arc(0, 0, r * .72, -.4, 2.6); ctx.stroke();
    }
    // верхнее «небо» отражением
    var sky = ctx.createLinearGradient(0, -r, 0, r * .1);
    sky.addColorStop(0, 'rgba(190,215,255,.22)');
    sky.addColorStop(1, 'rgba(190,215,255,0)');
    ctx.fillStyle = sky;
    ctx.beginPath(); ctx.arc(0, 0, r, 0, 6.3); ctx.fill();
    // нижнее затемнение
    var bot = ctx.createLinearGradient(0, r * .15, 0, r);
    bot.addColorStop(0, 'rgba(0,0,20,0)');
    bot.addColorStop(1, 'rgba(0,0,20,.35)');
    ctx.fillStyle = bot;
    ctx.beginPath(); ctx.arc(0, 0, r, 0, 6.3); ctx.fill();
    ctx.restore();

    // контур
    ctx.strokeStyle = 'rgba(0,0,0,.18)';
    ctx.lineWidth = Math.max(1, r * .04);
    ctx.beginPath(); ctx.arc(0, 0, r * .99, 0, 6.3); ctx.stroke();

    // главный блик
    var hl = ctx.createRadialGradient(-r * .34, -r * .42, 0, -r * .34, -r * .42, r * .42);
    hl.addColorStop(0, 'rgba(255,255,255,.95)');
    hl.addColorStop(.35, 'rgba(255,255,255,.55)');
    hl.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = hl;
    ctx.beginPath(); ctx.ellipse(-r * .34, -r * .42, r * .34, r * .24, -.7, 0, 6.3); ctx.fill();
    // вторичный блик
    ctx.fillStyle = 'rgba(255,255,255,.5)';
    ctx.beginPath(); ctx.ellipse(r * .3, r * .3, r * .16, r * .1, .8, 0, 6.3); ctx.fill();

    // имя — жетон участника на нижней трети шара (только если читается)
    if (r >= 15 && !b.onPodium) {
      var fs = Math.max(7, Math.min(r * .52, 11.5));
      var label = b.name.length > 12 ? b.name.slice(0, 11) + '…' : b.name;
      // если и так широко — ужимаем шрифт под ширину шара
      ctx.font = '800 ' + fs + 'px Manrope,sans-serif';
      var tw = ctx.measureText(label).width;
      var maxW = r * 1.7;
      if (tw > maxW) { fs = Math.max(6, fs * maxW / tw); ctx.font = '800 ' + fs + 'px Manrope,sans-serif'; }
      var ny = r * .34;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round'; ctx.miterLimit = 2;
      ctx.lineWidth = Math.max(2, fs * .38);
      ctx.strokeStyle = 'rgba(6,12,30,.62)';
      ctx.strokeText(label, 0, ny, maxW);
      ctx.fillStyle = 'rgba(255,255,255,.98)';
      ctx.fillText(label, 0, ny, maxW);
    }

    // дальние шарики приглушаем — стекло даёт глубину
    if (dim) {
      ctx.fillStyle = 'rgba(22,48,104,' + (dim * .34) + ')';
      ctx.beginPath(); ctx.arc(0, 0, r, 0, 6.3); ctx.fill();
    }
    ctx.restore();

    // на пьедестале имя — отдельной аккуратной плашкой под шариком
    if (b.onPodium && b.flyT === undefined) drawNamePlate(b);
  }

  function drawNamePlate(b) {
    var label = b.name.length > 16 ? b.name.slice(0, 15) + '…' : b.name;
    var fs = clamp(b.r * .40, 10, 14);
    var padX = fs * .62, padY = fs * .42;
    ctx.save();
    ctx.font = '800 ' + fs + 'px Manrope,sans-serif';
    var tw = Math.min(ctx.measureText(label).width, b.r * 4.4);
    var w = tw + padX * 2, h = fs + padY * 2;
    var x = b.x, y = b.y - b.r - h * .58;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x - w / 2, y - h / 2, w, h, h / 2);
    else ctx.rect(x - w / 2, y - h / 2, w, h);
    ctx.fillStyle = 'rgba(8,16,36,.80)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,215,110,.55)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(255,236,186,.98)';
    ctx.fillText(label, x, y + .5, b.r * 4.4);
    ctx.restore();
  }

  // шлейф движения для летящего шарика
  function drawTrail(b) {
    if (!b.trail || b.trail.length < 2) return;
    for (var i = 0; i < b.trail.length; i++) {
      var p = b.trail[i];
      var k = (i + 1) / b.trail.length;
      ctx.globalAlpha = .16 * k;
      ctx.fillStyle = b.color;
      ctx.beginPath(); ctx.arc(p.x, p.y, b.r * (.55 + .4 * k), 0, 6.3); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function star(c, x, y, r, points, col) {
    c.fillStyle = col;
    c.beginPath();
    for (var i = 0; i < points * 2; i++) {
      var rad = i % 2 === 0 ? r : r * .42;
      var a = (i / (points * 2)) * Math.PI * 2 - Math.PI / 2;
      var px = x + Math.cos(a) * rad, py = y + Math.sin(a) * rad;
      if (i === 0) c.moveTo(px, py); else c.lineTo(px, py);
    }
    c.closePath(); c.fill();
  }

  function shade(hex, amt) {
    var c = hex.replace('#', '');
    if (c.length === 3) c = c[0] + c[0] + c[1] + c[1] + c[2] + c[2];
    var n = parseInt(c, 16);
    var r = clamp(((n >> 16) & 255) + amt * 255, 0, 255);
    var g = clamp(((n >> 8) & 255) + amt * 255, 0, 255);
    var b = clamp((n & 255) + amt * 255, 0, 255);
    return 'rgb(' + (r | 0) + ',' + (g | 0) + ',' + (b | 0) + ')';
  }

  function drawHelper() {
    if (!img.helper) return;
    var w = helper.hw, h = helper.hh;
    var lift = helper.jump || 0;

    // тень остаётся на полу, когда помощница подпрыгивает
    ctx.save();
    ctx.globalAlpha = .30 * clamp(1 + lift / (h * .10), .25, 1);
    ctx.fillStyle = '#000';
    ctx.beginPath();
    ctx.ellipse(helper.x, helper.y + h * .48, w * .27 * clamp(1 + lift / (h * .3), .7, 1), w * .07, 0, 0, 6.3);
    ctx.fill();
    ctx.restore();

    ctx.save();
    var bob = Math.sin(t * 1.7) * h * .006 + (helper.bob || 0) + lift;
    ctx.translate(helper.x, helper.y + bob);
    ctx.rotate(helper.lean * 0.07 + (helper.sway || 0));
    var sq = helper.squash || 0;
    ctx.scale(1 + sq * .5, 1 - sq);
    ctx.drawImage(img.helper, -w / 2, -h / 2, w, h);
    ctx.restore();
  }

  /* ================= пьедестал (картинка) ================= */
  var POD = {
    // доли от картинки пьедестала (измерены по снежным подушкам):
    // центр ступени и верх подушки
    slots: [{ fx: .507, fy: .235 }, { fx: .202, fy: .338 }, { fx: .806, fy: .411 }]
  };

  function podiumSlot(rank) {
    var p = scene.podium;
    var s = POD.slots[rank];
    var px = p.x - p.w / 2 + s.fx * p.w;
    var py = p.y - p.h + s.fy * p.h * (0.55 + 0.45 * podiumRise) + p.h * .085;
    return {
      x: px,
      baseY: p.y,
      topY: py,
      sw: p.w * .22,
      hh: (p.y - py)
    };
  }

  function drawPodium() {
    if (podiumRise <= 0.001 || !img.podium) return;
    var p = scene.podium;
    // тень под пьедесталом
    ctx.save();
    ctx.globalAlpha = .34; ctx.fillStyle = '#000';
    ctx.beginPath(); ctx.ellipse(p.x, p.y + p.h * .02, p.w * .50, p.h * .12, 0, 0, 6.3); ctx.fill();
    ctx.restore();

    // отражение на полу
    drawReflection(img.podium, p.x, p.y - p.h / 2, p.w, p.h, p.y, .10);

    var h = p.h * (0.55 + 0.45 * podiumRise);
    ctx.drawImage(img.podium, p.x - p.w / 2, p.y - h, p.w, h);

    // шарики на пьедестале
    placed.forEach(function (item) {
      var b = item.ball;
      if (!b || !b.onPodium) return;
      if (b.flyT !== undefined) return; // летящий шарик рисуется поверх сцены
      if (item.glow > 0) {
        var gr = ctx.createRadialGradient(b.x, b.y, b.r * .4, b.x, b.y, b.r * 3.0);
        gr.addColorStop(0, 'rgba(255,226,150,' + (.34 * item.glow) + ')');
        gr.addColorStop(1, 'rgba(255,226,150,0)');
        ctx.fillStyle = gr;
        ctx.beginPath(); ctx.arc(b.x, b.y, b.r * 3.0, 0, 6.3); ctx.fill();
      }
      drawBall(b);
    });
    window.__placed = placed.map(function (it) {
      return { n: it.ball.name, x: Math.round(it.ball.x), y: Math.round(it.ball.y), r: Math.round(it.ball.r),
        on: !!it.ball.onPodium, fly: it.ball.flyT, land: it.ball.landT, carry: !!it.ball.carry,
        stage: it.ball.stage, act: it.ball === activeBall };
    });
  }

  /* ================= частицы и снег ================= */
  function drawParticles() {
    particles.forEach(function (p) {
      var k = 1 - p.age / p.life;
      if (k <= 0) return;
      if (p.kind === 'conf') {
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
        ctx.globalAlpha = Math.min(1, k * 1.7);
        ctx.fillStyle = p.col;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      } else {
        ctx.globalAlpha = k;
        ctx.fillStyle = p.col;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r * (0.4 + k * .8), 0, 6.3); ctx.fill();
      }
      ctx.globalAlpha = 1;
    });
  }

  function drawFlakes() {
    ctx.fillStyle = 'rgba(255,255,255,.5)';
    flakes.forEach(function (f) {
      ctx.globalAlpha = f.a;
      ctx.beginPath(); ctx.arc(f.x, f.y, f.s, 0, 6.3); ctx.fill();
    });
    ctx.globalAlpha = 1;
  }

  function stepParticles(dt) {
    for (var i = particles.length - 1; i >= 0; i--) {
      var p = particles[i];
      p.age += dt;
      if (p.age >= p.life) { particles.splice(i, 1); continue; }
      p.vy += (p.kind === 'conf' ? 420 : 90) * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.kind === 'conf') { p.rot += p.vr * dt; p.vx *= .99; }
      else { p.vx *= .96; p.vy *= .96; }
    }
    flakes.forEach(function (f) {
      f.y += f.v * dt; f.x += Math.sin(t * .7 + f.ph) * 12 * dt;
      if (f.y > H + 8) { f.y = -8; f.x = Math.random() * W; }
    });
  }

  /* ================= сценарий показа ================= */
  var TIMELINE = [
    // раунд 1 — третье место
    { at: 0.0, fn: function () { setPhase('title'); } },
    { at: 2.4, fn: function () { startRound(0, 2); } },
    { at: 5.4, fn: function () { setPhase('pour'); pourBall(2); } },
    { at: 7.9, fn: function () { setPhase('take'); goTake(); } },
    { at: 10.4, fn: function () { setPhase('carry'); goCarry(2); } },
    { at: 12.8, fn: function () { setPhase('place'); placeBall(2); } },
    { at: 14.2, fn: function () { goHome(); } },
    // раунд 2 — второе место
    { at: 15.4, fn: function () { startRound(1, 1); } },
    { at: 18.2, fn: function () { setPhase('pour'); pourBall(1); } },
    { at: 20.7, fn: function () { setPhase('take'); goTake(); } },
    { at: 23.2, fn: function () { setPhase('carry'); goCarry(1); } },
    { at: 25.6, fn: function () { setPhase('place'); placeBall(1); } },
    { at: 27.0, fn: function () { goHome(); } },
    // раунд 3 — победитель
    { at: 28.2, fn: function () { startRound(2, 0); } },
    { at: 31.0, fn: function () { setPhase('pour'); pourBall(0); } },
    { at: 33.5, fn: function () { setPhase('take'); goTake(); } },
    { at: 36.0, fn: function () { setPhase('carry'); goCarry(0); } },
    { at: 38.4, fn: function () { setPhase('place'); placeBall(0); } },
    { at: 39.8, fn: function () { goHome(); } },
    // финал
    { at: 41.4, fn: function () { setPhase('final'); finale(); } },
    { at: 47.0, fn: function () { showProtocol(); } }
  ];
  var tIndex = 0;

  function setPhase(p) { phase = p; phaseT = 0; }

  function setRoundUI(k, rank) {
    if (!elRound) return;
    var places = ['🥇 1 место', '🥈 2 место', '🥉 3 место'];
    elRoundT.innerHTML = 'Раунд <b>' + (k + 1) + '</b> из 3 · ' + places[rank];
    for (var i = 0; i < elRoundD.children.length; i++) {
      elRoundD.children[i].className = i <= k ? 'on' : '';
    }
    elRound.classList.add('show');
  }

  function startRound(k, rank) {
    setRoundUI(k, rank);
    setPhase('spin');
    kickSpin(k + 1);
  }

  function kickSpin(n) {
    knob.spin = 1;
    machine.shake = 1;
    Music.click(Music.ctx ? Music.ctx.currentTime : 0);
    elHint.textContent = 'Крутим барабан…';
    elHint.classList.add('show');
  }

  function pourBall(idx) {
    if (!order[idx]) return;
    var name = order[idx];
    var b = balls.find(function (x) { return x.name === name && x !== activeBall && !x.onPodium; });
    if (!b) b = balls.find(function (x) { return x !== activeBall && !x.onPodium; });
    if (!b) return;
    activeBall = b;
    b.inSphere = true;
    b.hidden = false;
    b.stage = 'tease';
    b.stageT = 0;
    b.fromX = b.x; b.fromY = b.y;
    machine.glow = 1;
    var now = Music.ctx ? Music.ctx.currentTime : 0;
    Music.drumroll(now, 1.0);
    Music.riser(now - .05, 1.05);
    elHint.textContent = 'Барабан замедляется…';
    elHint.classList.add('show');
  }

  function goTake() {
    // помощник наклоняется к лотку и берёт шарик
    var tx = scene.portrait ? scene.chute.x + helper.hw * .26 : scene.chute.x - helper.hw * .86;
    helper.target = { x: tx, y: helper.baseY, lean: 1 };
    if (activeBall) activeBall.carry = true;
    Music.click(Music.ctx ? Music.ctx.currentTime : 0);
    elHint.textContent = 'Помощница берёт шарик…';
    elHint.classList.add('show');
  }

  function goCarry(rank) {
    var slot = podiumSlot(rank);
    var tx = scene.portrait
      ? W * 0.83
      : clamp(slot.x + helper.hw * 1.12, helper.hw * .52, W - helper.hw * .52);
    helper.target = { x: tx, y: helper.baseY, lean: .30 };
    helper.walking = 1;
    if (activeBall) { activeBall.trail = []; }
    elHint.textContent = ['Несём золотой шарик…', 'Несём серебряный шарик…', 'Несём бронзовый шарик…'][rank];
    elHint.classList.add('show');
  }

  function placeBall(rank) {
    var slot = podiumSlot(rank);
    if (!activeBall) return;
    var b = activeBall;
    window.__placeDbg = { rank: rank, slotX: Math.round(slot.x), slotTop: Math.round(slot.topY), rise: podiumRise, name: b.name };
    b.onPodium = true;
    // если шарик не успел пройти путь до лотка (просадка кадров) — ставим из лотка
    if (b.stage) {
      b.stage = undefined; b.stageT = 0; b.hidden = false; b.inSphere = false;
      b.x = scene.chute.x; b.y = scene.chute.y + 4;
    }
    // на пьедестале шарик ближе к камере — чуть крупнее, чтобы имя читалось
    b.r = clamp(b.r * 1.3, 12, 28);
    b.podiumX = slot.x;
    b.podiumY = slot.topY - b.r * .62;
    b.flyFrom = { x: b.x, y: b.y };
    b.flyT = 0;
    b.landT = undefined;
    b.carry = false;
    b.stage = undefined; b.stageT = 0;
    placed.push({ ball: b, rank: rank, glow: 0 });
    var now = Music.ctx ? Music.ctx.currentTime : 0;
    Music.drum(now, .7);
    elHint.textContent = 'Ставим на пьедестал…';
    elHint.classList.add('show');
    activeBall = null;
  }

  // момент касания подушки: вспышка, конфетти, баннер — всё по факту приземления
  function landPlace(item) {
    var b = item.ball, rank = item.rank;
    spark(b.x, b.y, 22, '#ffd76e', 130);
    confetti(b.x, b.y - 30, 34);
    var now = Music.ctx ? Music.ctx.currentTime : 0;
    Music.bell(now, [1046, 880, 698][rank], .3, 1.1);
    Music.drum(now, 1);
    flash = { t: 0, x: b.x, y: b.y, r: Math.max(170, W * .16) };
    cam.punch = 1; cam.shake = .55;
    helper.jumpV = -helper.hh * 1.05;
    elHint.textContent = 'На пьедестале!';
    if (b.name) elBanner.textContent = ['🥇 1 место — ' + b.name, '🥈 2 место — ' + b.name, '🥉 3 место — ' + b.name][rank];
    elBanner.classList.add('show');
    setTimeout(function () { elBanner.classList.remove('show'); }, 2900);
  }

  function goHome() {
    helper.target = { x: helper.baseX, y: helper.baseY, lean: 0 };
    elHint.classList.remove('show');
  }

  function finale() {
    podiumRise = 1;
    confetti(W * .5, H * .28, 70);
    cam.punch = .8; cam.shake = .4;
    for (var i = 0; i < 4; i++) {
      (function (k) {
        setTimeout(function () {
          spark(W * (.2 + Math.random() * .6), H * (.15 + Math.random() * .2), 26, ['#ffd76e', '#7dff9b', '#7ad7ff', '#ff8fab'][k % 4], 180);
        }, k * 700);
      })(i);
    }
    var w = order[0] || results[0] || '';
    elBanner.textContent = '🏆 Победитель — ' + w;
    elBanner.classList.add('show');
    setTimeout(function () { elBanner.classList.remove('show'); }, 3800);
  }

  function showProtocol() {
    var rows = document.getElementById('dwRows');
    var medals = ['🥇', '🥈', '🥉'];
    rows.innerHTML = '';
    results.forEach(function (name, i) {
      var d = document.createElement('div');
      d.className = 'dw-row g' + (i + 1);
      d.innerHTML = '<span class="med">' + medals[i] + '</span><span class="nm">' + esc(name) +
        '</span><span class="pl">' + (i + 1) + ' место</span>';
      rows.appendChild(d);
    });
    try { localStorage.setItem(RESULT_KEY, JSON.stringify({ order: order, at: Date.now() })); } catch (e) {}
    elProto.classList.add('show');
    elSkip.style.display = 'none';
    elHint.classList.remove('show');
    elTitle.classList.remove('show');
    if (elRound) elRound.classList.remove('show');
    Music.stop();
    confetti(W * .5, H * .3, 60);
    setTimeout(function () {
      var btn = document.getElementById('dwAgain');
      if (btn) { try { btn.focus({ preventScroll: true }); } catch (e) {} }
    }, 400);
    root.setAttribute('aria-hidden', 'false');
  }

  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); }

  function skipToEnd() {
    if (!running) return;
    clearTitleTimers();
    elTitle.classList.remove('show');
    tIndex = TIMELINE.length;
    // добить пьедестал: всё, что не успели, ставим мгновенно
    for (var r = 0; r < 3; r++) {
      var done = placed.some(function (it) { return it.rank === r; });
      if (done) continue;
      var nm = results[r] || order[r];
      var b = balls.find(function (x) { return x.name === nm && !x.onPodium && x !== activeBall; }) ||
              balls.find(function (x) { return !x.onPodium && x !== activeBall; });
      if (!b) continue;
      if (b === activeBall) activeBall = null;
      b.onPodium = true; b.inSphere = false; b.hidden = false; b.carry = false;
      b.stage = undefined; b.flyT = undefined; b.landT = undefined;
      var slot = podiumSlot(r);
      b.r = clamp(b.r * 1.3, 12, 28);
      b.podiumX = slot.x; b.podiumY = slot.topY - b.r * .62;
      b.x = b.podiumX; b.y = b.podiumY;
      placed.push({ ball: b, rank: r, glow: 0 });
    }
    activeBall = null;
    podiumRise = 1;
    elBanner.classList.remove('show');
    elHint.classList.remove('show');
    showProtocol();
  }

  /* ================= движение помощника ================= */
  function stepHelper(dt) {
    if (!isFinite(helper.vx)) helper.vx = 0;
    if (!isFinite(helper.vy)) helper.vy = 0;
    var tx = helper.tx != null ? helper.tx : helper.baseX;
    var ty = helper.ty != null ? helper.ty : helper.baseY;
    // пружина: плавно, с инерцией и лёгким перелётом
    var k = 46, damp = 10.5;
    var ax = (tx - helper.x) * k - helper.vx * damp;
    var ay = (ty - helper.y) * k - helper.vy * damp;
    helper.vx += ax * dt; helper.vy += ay * dt;
    helper.x += helper.vx * dt; helper.y += helper.vy * dt;

    var speed = Math.hypot(helper.vx, helper.vy);
    helper.walking = lerp(helper.walking, clamp(speed / 150, 0, 1), 1 - Math.pow(.02, dt));
    helper.lean = lerp(helper.lean, helper.tlean || 0, 1 - Math.pow(.015, dt));
    // шаг: подпрыгивание и покачивание
    helper.bob = Math.sin(t * 10.5) * helper.hh * .014 * helper.walking
      + Math.sin(t * 21) * helper.hh * .004 * helper.walking;
    helper.sway = Math.sin(t * 10.5 + 1.2) * .022 * helper.walking;
    helper.squash = lerp(helper.squash || 0, helper.walking * .05 + Math.abs(helper.lean) * .03, 1 - Math.pow(.05, dt));
  }

  function applyTarget() {
    if (helper.target) {
      helper.tx = helper.target.x; helper.ty = helper.target.y; helper.tlean = helper.target.lean;
      helper.target = null;
    }
  }

  /* ================= главный цикл ================= */
  function scheduleFrame(id) {
    requestAnimationFrame(function (now) {
      if (id !== runId) return;
      frame(now);
    });
  }

  function frame(now) {
    if (!running) return;
    if (window.__drawFreeze) { drawScene(); scheduleFrame(runId); return; }
    var dt = Math.min((now - lastFrame) / 1000, .12);
    lastFrame = now;
    t = (now - t0) / 1000;
    phaseT += dt;
    window.__dstate = {
      t: Math.round(t * 10) / 10, phase: phase, drama: Math.round(drama * 100) / 100,
      stage: activeBall && activeBall.stage, z: Math.round(cam.z * 1000) / 1000,
      flash: !!flash
    };

    // события сценария: не больше одного за кадр, иначе при просадке fps
    // пачка событий срабатывает разом и шарик ставится, не успев выпасть
    if (tIndex < TIMELINE.length && TIMELINE[tIndex].at <= t) {
      try { TIMELINE[tIndex].fn(); } catch (e) { console.error(e); }
      tIndex++;
    }

    // ручка
    if (knob.spin > 0) {
      knob.rot += dt * 9 * knob.spin;
      knob.spin = Math.max(0, knob.spin - dt * .55);
      machine.shake = Math.max(0, machine.shake - dt * .8);
    }
    machine.glow = Math.max(0, machine.glow - dt * .7);
    if (podiumRise < 1 && t > 36) podiumRise = Math.min(1, podiumRise + dt * .8);

    // камера: мягкий «наезд» на кадр в момент постановки
    cam.punch = Math.max(0, cam.punch - dt * 1.9);
    cam.shake = Math.max(0, cam.shake - dt * 1.5);
    cam.z = 1 + cam.punch * .034;

    // пьедестал поднимается на первых секундах
    if (podiumRise < 1) podiumRise = clamp(podiumRise + dt * 1.15, 0, 1);

    // затемнение перед выпадением
    var dTarget = 0;
    if (activeBall) {
      if (activeBall.stage === 'tease') dTarget = 1;
      else if (activeBall.stage === 'fall' || activeBall.stage === 'hidden') dTarget = .72;
      else if (activeBall.stage === 'roll') dTarget = .22;
    }
    drama = lerp(drama, dTarget, 1 - Math.pow(.015, dt));

    if (flash) { flash.t += dt; if (flash.t > .8) flash = null; }

    // помощница радуется успешной постановке — лёгкий подскок
    helper.jumpV += 2600 * dt;
    helper.jump += helper.jumpV * dt;
    if (helper.jump > 0) {
      helper.jump = 0;
      helper.jumpV = helper.jumpV > 280 ? -helper.jumpV * .26 : 0;
    }

    stepBalls(dt, knob.spin > .15 ? 1 : 0);
    stepParticles(dt);
    for (var bi = 0; bi < bokeh.length; bi++) {
      var bo = bokeh[bi];
      bo.x += bo.vx * dt + Math.sin(t * .5 + bo.ph) * .18;
      bo.y += bo.vy * dt;
      if (bo.y < -bo.r) { bo.y = H * .72 + bo.r; bo.x = Math.random() * W; }
      if (bo.x < -bo.r) bo.x = W + bo.r;
      if (bo.x > W + bo.r) bo.x = -bo.r;
    }
    for (var fi = 0; fi < fgFlakes.length; fi++) {
      var ff = fgFlakes[fi];
      ff.y += ff.v * dt;
      ff.x += Math.sin(t * .4 + ff.ph) * 9 * dt;
      if (ff.y - ff.r > H) { ff.y = -ff.r; ff.x = Math.random() * W; }
    }
    applyTarget();
    stepHelper(dt);

    // приземление шариков на пьедестал: полёт по дуге, отскок, подсветка
    placed.forEach(function (item) {
      var b = item.ball;
      if (!b) return;
      if (b.flyT !== undefined) {
        b.flyT += dt;
        var u = clamp(b.flyT / .85, 0, 1);
        var e = easeInOut(u);
        var cx = (b.flyFrom.x + b.podiumX) / 2;
        var cy = Math.min(b.flyFrom.y, b.podiumY) - b.r * 2.6;
        b.x = (1 - e) * (1 - e) * b.flyFrom.x + 2 * (1 - e) * e * cx + e * e * b.podiumX;
        b.y = (1 - e) * (1 - e) * b.flyFrom.y + 2 * (1 - e) * e * cy + e * e * b.podiumY;
        b.trail = b.trail || [];
        b.trail.push({ x: b.x, y: b.y });
        if (b.trail.length > 7) b.trail.shift();
        if (u >= 1) { b.flyT = undefined; b.landT = 0; b.trail = []; item.glow = 1; landPlace(item); }
      } else if (b.landT !== undefined) {
        b.landT += dt;
        var u2 = clamp(b.landT / .75, 0, 1);
        var bounce = Math.sin(u2 * Math.PI * 2.3) * Math.exp(-u2 * 3.4) * b.r * .55;
        b.y = b.podiumY - Math.max(0, bounce);
        b.squash = (1 - u2) * .45;
        if (u2 >= 1) { b.landT = undefined; b.squash = 0; b.y = b.podiumY; }
      }
      if (item.glow > 0) item.glow = Math.max(0, item.glow - dt * .7);
    });

    // активный шарик
    if (activeBall) {
      var b = activeBall;
      if (b.stage === 'tease') {
        // дрожь и подсветка: «кто же выпадет»
        b.stageT += dt;
        b.x = b.fromX + (Math.random() - .5) * 3.2;
        b.y = b.fromY + (Math.random() - .5) * 3.2;
        if (b.stageT > 1.0) { b.stage = 'fall'; b.stageT = 0; b.fromX = b.x; b.fromY = b.y; }
      } else if (b.stage === 'fall') {
        b.stageT += dt;
        var uf = clamp(b.stageT / .62, 0, 1);
        var sp2 = scene.sphere;
        b.x = lerp(b.fromX, sp2.x, easeIn(uf) * .55);
        b.y = lerp(b.fromY, sp2.y + sp2.r * .80, easeIn(uf));
        if (uf >= 1) { b.stage = 'hidden'; b.stageT = 0; b.hidden = true; b.inSphere = false; }
      } else if (b.stage === 'hidden') {
        // шарик уходит внутрь корпуса — снаружи его не видно
        b.stageT += dt;
        if (b.stageT > .55) {
          b.stage = 'roll'; b.stageT = 0; b.hidden = false;
          b.x = scene.chute.x; b.y = scene.chute.y - 2;
          spark(scene.chute.x, scene.chute.y, 16, '#ffd76e', 110);
          Music.bell(Music.ctx ? Music.ctx.currentTime : 0, 880, .14, .5);
          elHint.textContent = 'Шарик выпал!';
        }
      } else if (b.stage === 'roll') {
        b.stageT += dt;
        var ur = clamp(b.stageT / .55, 0, 1);
        b.y = lerp(scene.chute.y - 2, scene.chute.y + 4, easeOut(ur));
        b.x = scene.chute.x + Math.sin(ur * Math.PI) * 9;
        b.squash = Math.sin(ur * Math.PI) * .35;
        if (ur >= 1) { b.stage = undefined; b.rest = true; b.squash = 0; }
      } else if (b.squash > 0) {
        b.squash = Math.max(0, b.squash - dt * 2.4);
      } else if (b.carry) {
        var tip = { x: helper.x + helper.hw * .26, y: helper.y + helper.hh * .20 };
        b.x = lerp(b.x, tip.x, 1 - Math.pow(.002, dt));
        b.y = lerp(b.y, tip.y, 1 - Math.pow(.002, dt));
      }
    }

    drawScene();
    scheduleFrame(runId);
  }

  /* ================= старт показа ================= */
  var RESULT_KEY = 'drawResult:v2';

  function startShow(finalOrder) {
    injectCSS();
    buildOverlay();
    Music.init();

    order = finalOrder.slice();
    results = order.slice(0, 3);

    layout();
    buildLayers();
    makeBalls(order);
    placed = [];
    particles = []; flakes = [];
    var r = rng(7);
    for (var i = 0; i < 70; i++) flakes.push({ x: r() * W, y: r() * H, s: .8 + r() * 2, v: 16 + r() * 30, a: .18 + r() * .35, ph: r() * 6.3 });
    bokeh = [];
    var rb = rng(23);
    for (var j = 0; j < 16; j++) {
      bokeh.push({
        x: rb() * W, y: rb() * H * .72, r: 7 + rb() * 26,
        vx: (rb() - .5) * 5, vy: -4 - rb() * 9,
        a: .05 + rb() * .10, ph: rb() * 6.3
      });
    }
    fgFlakes = [];
    var rf = rng(31);
    for (var k = 0; k < 9; k++) {
      fgFlakes.push({
        x: rf() * W, y: rf() * H, r: 16 + rf() * 34,
        v: 12 + rf() * 26, a: .04 + rf() * .07, ph: rf() * 6.3
      });
    }

    helper.x = helper.baseX; helper.y = helper.baseY;
    helper.tx = helper.baseX; helper.ty = helper.baseY;
    helper.vx = 0; helper.vy = 0;
    helper.lean = 0; helper.tlean = 0; helper.walking = 0;
    helper.bob = 0; helper.sway = 0; helper.squash = 0;
    helper.target = null; helper.tx = helper.baseX; helper.ty = helper.baseY;
    knob.rot = 0; knob.spin = 0;
    machine.shake = 0; machine.glow = 0;
    podiumRise = 0;
    cam.z = 1; cam.punch = 0; cam.shake = 0;
    drama = 0; flash = null;
    helper.jump = 0; helper.jumpV = 0;
    activeBall = null; phase = 'idle'; phaseT = 0;

    elTitle.classList.remove('show');
    elBanner.classList.remove('show');
    elHint.classList.remove('show');
    elProto.classList.remove('show');
    if (elRound) elRound.classList.remove('show');
    elSkip.style.display = 'block';
    document.getElementById('dwSub').textContent = order.length + ' участников · три шарика решают всё';
    clearTitleTimers();
    titleTimers.push(setTimeout(function () { elTitle.classList.add('show'); }, 500));
    titleTimers.push(setTimeout(function () { elTitle.classList.remove('show'); }, 4200));

    root.classList.add('on');
    document.body.style.overflow = 'hidden';
    root.addEventListener('pointerdown', unlockAudio, { once: true });
    document.addEventListener('keydown', unlockAudio, { once: true });
    Music.init();
    Music.start();
    syncMute();

    tIndex = 0; t = 0; t0 = performance.now(); lastFrame = performance.now();
    running = true; runId++;
    scheduleFrame(runId);
  }

  /* ================= экран тишины ================= */
  function showQuiet() {
    if (document.getElementById('quietRoot')) { document.getElementById('quietRoot').classList.add('on'); tick(); return; }
    var q = document.createElement('div');
    q.id = 'quietRoot';
    q.innerHTML = '<canvas class="qr-snow" id="qrSnow"></canvas>' +
      '<div class="qr-card"><span class="flutter">❄️</span><h1>Сутки тишины</h1>' +
      '<p class="sub">Приём заявок завершён. Итоги — ' + (isNaN(DRAW_AT) ? 'скоро' : fmtMSK(DRAW_AT)) + ' по МСК.</p>' +
      '<div class="qr-clock">' +
      '<div class="qr-u"><div class="v" id="qD">0</div><div class="l">дней</div></div>' +
      '<div class="qr-u"><div class="v" id="qH">0</div><div class="l">часов</div></div>' +
      '<div class="qr-u"><div class="v" id="qM">0</div><div class="l">минут</div></div>' +
      '<div class="qr-u"><div class="v" id="qS">0</div><div class="l">секунд</div></div>' +
      '</div><p class="qr-note">🔔 Загляни вовремя — в назначенный час появится кнопка «Результаты»</p></div>';
    document.body.appendChild(q);
    injectCSS();
    q.classList.add('on');
    quietSnow();
    tick();
    setInterval(tick, 1000);
  }

  function tick() {
    var q = document.getElementById('quietRoot');
    if (!q || !q.classList.contains('on')) return;
    var left = Math.max(0, DRAW_AT - Date.now());
    var s = Math.floor(left / 1000);
    var d = Math.floor(s / 86400); s -= d * 86400;
    var h = Math.floor(s / 3600); s -= h * 3600;
    var mm = Math.floor(s / 60); s -= mm * 60;
    var set = function (id, v) { var e = document.getElementById(id); if (e) e.textContent = v; };
    set('qD', d); set('qH', h); set('qM', mm); set('qS', s);
    if (left <= 0) quietResultsGate(q);
  }

  function quietSnow() {
    var c = document.getElementById('qrSnow');
    if (!c) return;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    c.width = innerWidth * dpr; c.height = innerHeight * dpr;
    var g = c.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    var r = rng(11), fl = [];
    for (var i = 0; i < 90; i++) fl.push({ x: r() * innerWidth, y: r() * innerHeight, s: .8 + r() * 2.4, v: 14 + r() * 28, ph: r() * 6.3 });
    (function loop() {
      var q = document.getElementById('quietRoot');
      if (!q || !q.classList.contains('on')) return;
      g.clearRect(0, 0, innerWidth, innerHeight);
      var tt = performance.now() / 1000;
      fl.forEach(function (f) {
        f.y += f.v / 60; f.x += Math.sin(tt + f.ph) * .3;
        if (f.y > innerHeight) { f.y = -5; f.x = Math.random() * innerWidth; }
        g.fillStyle = 'rgba(255,255,255,.5)';
        g.beginPath(); g.arc(f.x, f.y, f.s, 0, 6.3); g.fill();
      });
      requestAnimationFrame(loop);
    })();
  }

  /* ================= данные ================= */
  function fetchOrder(cb, fail) {
    // 1) готовый порядок из config.js (заполняется после розыгрыша)
    if (DRAW_ORDER) { cb(DRAW_ORDER.slice()); return; }
    // 2) серверный розыгрыш (Apps Script ?action=draw), если он настроен
    if (!ENDPOINT || QS.get('local') === '1') {
      if (FORCE) { cb(shuffle(fallbackNames())); return; }
      if (fail) fail('Итоги ещё не опубликованы');
      return;
    }
    var tries = 0;
    (function attempt() {
      tries++;
      fetch(ENDPOINT + '?action=draw&_=' + Date.now())
        .then(function (r) { return r.json(); })
        .then(function (j) {
          if (j && j.order && j.order.length >= 3) cb(j.order);
          else throw new Error('bad');
        })
        .catch(function () {
          if (tries < 3) setTimeout(attempt, 2500);
          else if (FORCE) cb(shuffle(fallbackNames()));
          else if (fail) fail('Не получилось загрузить итоги — попробуйте ещё раз');
        });
    })();
  }

  function shuffle(a) {
    var b = a.slice();
    for (var i = b.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t2 = b[i]; b[i] = b[j]; b[j] = t2; }
    return b;
  }

  function fallbackNames() {
    if (N_FORCE > 0) { var a = []; for (var i = 1; i <= N_FORCE; i++) a.push('Участник ' + i); return a; }
    return TEST_NAMES;
  }

  function beginDraw(fromQuiet, fail) {
    if (starting) return;
    starting = true;
    var q = document.getElementById('quietRoot');
    loadImages(function () {
      fetchOrder(function (ord) {
        starting = false;
        if (q) q.classList.remove('on');
        startShow(ord);
      }, function (msg) {
        starting = false;
        if (fail) fail(msg);
      });
    });
  }

  /* ================= кнопка «Результаты» и экран итогов ================= */
  function fmtMSK(ts) {
    if (isNaN(ts)) return '';
    var d = new Date(ts + 3 * 3600 * 1000);
    function p2(n) { return (n < 10 ? '0' : '') + n; }
    return p2(d.getUTCDate()) + '.' + p2(d.getUTCMonth() + 1) + ' в ' + p2(d.getUTCHours()) + ':' + p2(d.getUTCMinutes());
  }

  function setTimerNote(html) {
    var note = document.getElementById('timerNote');
    if (note && note.innerHTML !== html) note.innerHTML = html;
  }

  function addResultsButton() {
    var b = document.getElementById('resultsBtn');
    if (b) return b;
    var cta = document.querySelector('.cta');
    if (!cta) return null;
    b = document.createElement('button');
    b.id = 'resultsBtn'; b.type = 'button'; b.className = 'btn';
    b.textContent = '🏆 Результаты';
    b.style.cssText = 'border:0;cursor:pointer;font-family:inherit;';
    b.addEventListener('click', function () {
      if (b.disabled) return;
      b.disabled = true;
      if (root) root.classList.remove('on');
      beginDraw(true, function (msg) {
        b.disabled = false;
        setTimerNote('⚠️ ' + msg + '. Нажмите «Результаты» ещё раз.');
      });
    });
    cta.appendChild(b);
    return b;
  }

  function resultsMode() {
    addResultsButton();
    setTimerNote('Итоги подведены 🏆 Нажмите кнопку <b>«Результаты»</b>');
    // если app.js перепишет заметку — вернём свою; кнопку разблокируем, когда оверлей закрыт
    setInterval(function () {
      if (running) return;
      if (document.querySelector('.dw-proto.show')) return;
      var note = document.getElementById('timerNote');
      if (note && note.textContent.indexOf('Результаты') < 0 && note.textContent.indexOf('⚠') < 0) {
        setTimerNote('Итоги подведены 🏆 Нажмите кнопку <b>«Результаты»</b>');
      }
      var rb = document.getElementById('resultsBtn');
      if (rb && !starting) rb.disabled = false;
    }, 1200);
  }

  var quietGate = false;
  function quietResultsGate(q) {
    if (quietGate) return;
    quietGate = true;
    var card = q.querySelector('.qr-card');
    if (!card) return;
    var h1 = card.querySelector('h1'), sub = card.querySelector('.sub'), clock = card.querySelector('.qr-clock'), note = card.querySelector('.qr-note');
    if (h1) h1.textContent = 'Итоги подведены 🏆';
    if (sub) sub.textContent = 'Победители уже определены. Нажмите кнопку — и шарики всё расскажут.';
    if (clock) clock.style.display = 'none';
    if (note) note.textContent = '🎁 Три победителя · три подарка';
    if (!document.getElementById('quietResultsBtn')) {
      var btn = document.createElement('button');
      btn.id = 'quietResultsBtn'; btn.type = 'button';
      btn.style.cssText = 'margin:8px auto 6px;display:block;cursor:pointer;border:0;border-radius:999px;padding:14px 34px;font:800 17px Unbounded,Manrope,system-ui,sans-serif;color:#fff;background:linear-gradient(180deg,#ff7a45,#e63946 55%,#b5172c);box-shadow:0 10px 30px rgba(230,57,70,.5),0 0 30px rgba(255,215,110,.35);letter-spacing:.02em';
      btn.textContent = '🎁 Результаты';
      btn.addEventListener('click', function () {
        if (btn.disabled) return;
        btn.disabled = true;
        beginDraw(true, function (msg) {
          btn.disabled = false;
          var n = card.querySelector('.qr-note');
          if (n) n.textContent = '⚠️ ' + msg + '. Попробуйте ещё раз.';
        });
      });
      if (clock && clock.parentNode) clock.parentNode.insertBefore(btn, clock); else card.appendChild(btn);
    }
  }

  /* ================= boot ================= */
  function runBoot() {
    if (FORCE) {
      loadImages(function () {
        var ord = shuffle(fallbackNames());
        startShow(ord);
      });
      return;
    }
    var now = Date.now();
    if (QS.get('quiet') === 'now') { showQuiet(); return; }
    if (QS.get('results') === 'now') { resultsMode(); return; }
    if (!isNaN(DRAW_AT) && now >= DRAW_AT) { resultsMode(); return; }
    if (!isNaN(QUIET_FROM) && now >= QUIET_FROM) { showQuiet(); return; }
  }

  function boot() {
    withFreshConfig(runBoot);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  window.addEventListener('resize', function () {
    if (!running) return;
    var ow = W, oh = H;
    var oldSpR = scene.sphere ? scene.sphere.r : 0;
    layout();
    buildLayers();
    if (ow <= 0 || oh <= 0) return;
    var sx = W / ow, sy = H / oh;
    var k = oldSpR > 0 ? scene.sphere.r / oldSpR : 1;
    balls.forEach(function (b) {
      if (b.onPodium) return;
      b.x *= sx; b.y *= sy;
      b.vx *= sx; b.vy *= sy;
      b.r *= k;
      b.trail = [];
      if (b.flyFrom) { b.flyFrom.x *= sx; b.flyFrom.y *= sy; }
    });
    // шарики на пьедестале — пересчитать по новым слотам
    placed.forEach(function (item) {
      var b = item.ball;
      if (!b) return;
      b.r *= k;
      var slot = podiumSlot(item.rank);
      b.podiumX = slot.x; b.podiumY = slot.topY - b.r * .62;
      if (b.flyT === undefined) { b.x = b.podiumX; b.y = b.podiumY; }
    });
  });

  var hiddenAt = 0;
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) { hiddenAt = performance.now(); }
    else if (hiddenAt) {
      if (running) t0 += performance.now() - hiddenAt;
      lastFrame = performance.now();
      hiddenAt = 0;
    }
  });
  window.addEventListener('pagehide', function () { Music.stop(); });

})();
