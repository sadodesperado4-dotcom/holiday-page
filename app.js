/* =========================================================
   🎄 Новогодний розыгрыш — логика сайта
   ========================================================= */
(function () {
  "use strict";
  const CFG = window.RaffleConfig || {};
  const DEADLINE = new Date(CFG.deadline || "2026-12-24T23:59:59+03:00").getTime();
  let entriesClosed = false;
  function closeEntries() {
    if (entriesClosed) return;
    entriesClosed = true;
    const timer = document.getElementById("timer");
    if (timer) timer.classList.add("closed");
    const note = document.getElementById("timerNote");
    if (note) note.innerHTML = "Приём заявок завершён 🎄 Победителей объявим <b>25 декабря</b> в чате.";
    const btn = document.getElementById("submitBtn");
    if (btn) { btn.disabled = true; btn.textContent = "Приём заявок закрыт"; }
  }

  /* ---------- гирлянда: лампочки бегущей волной ---------- */
  (function garland() {
    const g = document.getElementById("garland");
    if (!g) return;
    const colors = ["b1", "b2", "b3", "b4", "b5"];
    const n = Math.max(10, Math.floor(window.innerWidth / 56));
    for (let i = 0; i < n; i++) {
      const b = document.createElement("span");
      b.className = "bulb " + colors[i % colors.length];
      b.style.left = ((i + 0.5) * (100 / n)) + "%";
      b.style.setProperty("--bd", ((i % 9) * 0.16).toFixed(2) + "s");
      g.appendChild(b);
    }
  })();

  /* ---------- звёздное мерцание фоном ---------- */
  (function twinkles() {
    const t = document.getElementById("twinkles");
    if (!t) return;
    const signs = ["✦", "✧", "·", "✦", "❄", "✧"];
    for (let i = 0; i < 26; i++) {
      const s = document.createElement("span");
      s.textContent = signs[i % signs.length];
      s.style.left = (Math.random() * 100) + "%";
      s.style.top = (Math.random() * 100) + "%";
      s.style.fontSize = (9 + Math.random() * 14) + "px";
      s.style.animationDelay = (Math.random() * 3.4).toFixed(2) + "s";
      s.style.animationDuration = (2.4 + Math.random() * 2.6).toFixed(2) + "s";
      t.appendChild(s);
    }
  })();

  /* ---------- снег: падает и тает у сугроба ---------- */
  (function snow() {
    const c = document.getElementById("snow");
    if (!c) return;
    const ctx = c.getContext("2d");
    let W, H, flakes = [];
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const DRIFT = 70; // у самой земли снежинка тает

    function resize() {
      W = c.width = window.innerWidth;
      H = c.height = window.innerHeight;
    }
    function make(atTop) {
      return {
        x: Math.random() * W,
        y: atTop ? -8 : Math.random() * (H - DRIFT),
        r: 1 + Math.random() * 3.5,
        sp: 0.5 + Math.random() * 1.5,
        dr: Math.random() * Math.PI * 2,
        o: 0.35 + Math.random() * 0.6,
        melt: 0
      };
    }
    function init() {
      resize();
      const count = Math.min(150, Math.floor(W / 9));
      flakes = Array.from({ length: count }, () => make(false));
    }
    function frame() {
      ctx.clearRect(0, 0, W, H);
      for (const f of flakes) {
        if (f.melt === 0 && f.y > H - DRIFT) f.melt = 1;
        if (f.melt > 0) {
          f.melt += 0.08;
          f.r *= 0.94;
          f.o *= 0.9;
          f.y += 0.3;
        } else {
          f.y += f.sp;
          f.dr += 0.01;
          f.x += Math.sin(f.dr) * 0.6;
          if (f.y > H + 6) Object.assign(f, make(true));
        }
        if (f.r < 0.35) Object.assign(f, make(true));
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(255,255,255," + f.o.toFixed(2) + ")";
        ctx.fill();
      }
      requestAnimationFrame(frame);
    }
    init();
    window.addEventListener("resize", init);
    if (!reduced) frame();
    else {
      flakes.forEach(f => { ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, 7); ctx.fillStyle = "rgba(255,255,255," + f.o + ")"; ctx.fill(); });
    }
  })();

  /* ---------- таймер обратного отсчёта ---------- */
  (function countdown() {
    const el = { d: t("t-d"), h: t("t-h"), m: t("t-m"), s: t("t-s") };
    function t(id) { return document.getElementById(id); }
    function pad(n) { return String(n).padStart(2, "0"); }
    function tick() {
      const left = DEADLINE - Date.now();
      let diff = Math.max(0, left);
      const d = Math.floor(diff / 86400000); diff -= d * 86400000;
      const h = Math.floor(diff / 3600000); diff -= h * 3600000;
      const m = Math.floor(diff / 60000); diff -= m * 60000;
      const s = Math.floor(diff / 1000);
      el.d.textContent = pad(d); el.h.textContent = pad(h);
      el.m.textContent = pad(m); el.s.textContent = pad(s);
      if (left <= 0) closeEntries();
    }
    tick();
    setInterval(tick, 1000);
  })();

  /* ---------- конфетти ---------- */
  function confetti(x, y) {
    const colors = ["#ffd76e", "#ff5b6e", "#3ddc84", "#5db6ff", "#fff", "#b48bff"];
    const cv = document.createElement("canvas");
    cv.width = innerWidth; cv.height = innerHeight;
    cv.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:200";
    document.body.appendChild(cv);
    const ctx = cv.getContext("2d");
    const parts = Array.from({ length: 120 }, () => ({
      x, y,
      vx: (Math.random() - 0.5) * 14,
      vy: Math.random() * -13 - 3,
      r: 3 + Math.random() * 5,
      c: colors[(Math.random() * colors.length) | 0],
      a: 1, spin: Math.random() * Math.PI
    }));
    (function go() {
      ctx.clearRect(0, 0, cv.width, cv.height);
      let alive = false;
      for (const p of parts) {
        p.vy += 0.35; p.x += p.vx; p.y += p.vy; p.a -= 0.011; p.spin += 0.2;
        if (p.a > 0) {
          alive = true;
          ctx.save();
          ctx.globalAlpha = Math.max(0, p.a);
          ctx.translate(p.x, p.y); ctx.rotate(p.spin);
          ctx.fillStyle = p.c;
          ctx.fillRect(-p.r, -p.r / 2, p.r * 2, p.r);
          ctx.restore();
        }
      }
      if (alive) requestAnimationFrame(go);
      else cv.remove();
    })();
  }

  /* ---------- счётчик участников ---------- */
  (function counter() {
    const box = document.getElementById("counter");
    const el = document.getElementById("cnt");
    if (!box || !el) return;
    if (!CFG.endpoint) { box.style.display = "none"; return; } // приёмник не настроен — не дурачимся
    fetch(CFG.endpoint + "?action=count")
      .then(r => r.json())
      .then(d => {
        if (d && typeof d.count === "number") el.textContent = d.count;
        else box.style.display = "none";
      })
      .catch(() => { box.style.display = "none"; });
  })();

  /* =========================================================
     ДИАЛОГ С ПОМОЩНИКОМ ДЕДА МОРОЗА
     ========================================================= */
  const STEPS = [
    {
      q: "Привет! 🎅 Я — помощник Деда Мороза. Как вас зовут?",
      field: "f-name",
      prog: "Вопрос <b>1</b> из 3",
      save: v => v.name
    },
    {
      q: "Ох, как здорово! ✨ А чего бы вы пожелали себе в 2027 году?",
      field: "f-wish",
      prog: "Вопрос <b>2</b> из 3",
      save: v => v.wish
    },
    {
      q: "Записал в блокнотик 📝 Последний вопрос: какой адрес у ближайшего к вам ПВЗ в период новогодних праздников?",
      field: "f-pickup",
      prog: "Вопрос <b>3</b> из 3",
      save: v => v.pickup
    },
    {
      q: "Всё записано! Осталось согласиться с правилами — и вы в списке участников 🎄",
      field: "f-final",
      prog: "Почти готово <b>✨</b>",
      save: () => null
    }
  ];

  let step = 0;
  const form = document.getElementById("joinForm");
  const bubble = document.getElementById("bubble");
  const qText = document.getElementById("qText");
  const typing = document.getElementById("typing");
  const prog = document.getElementById("prog");
  const nextBtn = document.getElementById("nextBtn");
  const backBtn = document.getElementById("backBtn");
  const overlay = document.getElementById("overlay");
  let qTimer = null;

  function showStep(i, instant) {
    step = i;
    const s = STEPS[i];

    // переключение полей
    document.querySelectorAll(".field, .final").forEach(el => el.classList.remove("on"));
    const fld = document.getElementById(s.field);
    if (fld) fld.classList.add("on");

    prog.innerHTML = s.prog;
    backBtn.style.visibility = i === 0 ? "hidden" : "visible";
    nextBtn.style.display = i === STEPS.length - 1 ? "none" : "";
    nextBtn.disabled = false;
    nextBtn.textContent = "Далее →";

    // «печатает» вопрос
    qText.textContent = "";
    typing.classList.add("on");
    clearTimeout(qTimer);
    const delay = instant ? 0 : 550 + Math.min(s.q.length * 12, 900);
    qTimer = setTimeout(() => {
      typing.classList.remove("on");
      qText.textContent = s.q;
      qText.style.animation = "none";
      void qText.offsetWidth;      // перезапуск анимации появления
      qText.style.animation = "";
      const input = fld && fld.querySelector("input, textarea, select");
      if (input && i < 3) input.focus({ preventScroll: true });
    }, delay);
  }

  function fail(fieldId, on) {
    const f = document.getElementById(fieldId);
    if (f) f.classList.toggle("err", !!on);
    if (on) {
      bubble.classList.remove("shake");
      void bubble.offsetWidth;
      bubble.classList.add("shake");
    }
  }

  function validate(i) {
    const name = form.name.value.trim();
    const wish = form.wish.value.trim();
    const address = form.address.value.trim();
    if (i === 0) { fail("f-name", !name); return !!name; }
    if (i === 1) { fail("f-wish", wish.length < 2); return wish.length >= 2; }
    if (i === 2) { fail("f-pickup", !address); return !!address; }
    return true;
  }

  nextBtn.addEventListener("click", () => {
    if (!validate(step)) return;
    if (step < STEPS.length - 1) showStep(step + 1);
  });
  backBtn.addEventListener("click", () => {
    if (step > 0) showStep(step - 1, true);
  });

  // Enter — вперёд (кроме textarea с Shift)
  form.addEventListener("keydown", e => {
    if (e.key === "Enter" && e.target.tagName !== "TEXTAREA" && step < 3) {
      e.preventDefault();
      nextBtn.click();
    }
  });

  ["name", "wish", "address"].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener("input", () => el.closest(".field").classList.remove("err"));
  });
  document.getElementById("agree").addEventListener("change", function () {
    document.getElementById("agreeLabel").classList.toggle("err", !this.checked);
  });

  /* ---------- отправка ---------- */
  form.addEventListener("submit", function (e) {
    e.preventDefault();

    if (Date.now() >= DEADLINE) { closeEntries(); return; }

    const agree = document.getElementById("agree").checked;
    if (!agree) {
      document.getElementById("agreeLabel").classList.add("err");
      bubble.classList.remove("shake");
      void bubble.offsetWidth;
      bubble.classList.add("shake");
      return;
    }

    const btn = document.getElementById("submitBtn");
    btn.disabled = true;
    btn.textContent = "Отправляем… 🎅";

    const payload = {
      name: form.name.value.trim(),
      wish: form.wish.value.trim(),
      pickup: form.pickup.value,
      address: form.address.value.trim(),
      ts: new Date().toLocaleString("ru-RU")
    };

    if (!CFG.endpoint) {
      console.warn("config.js: не заполнен endpoint — заявка НЕ отправлена:", payload);
      finish();
      return;
    }

    fetch(CFG.endpoint, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(payload)
    })
      .then(r => r.json())
      .then(d => {
        if (d && d.ok) finish();
        else throw new Error(d && d.error);
      })
      .catch(() => {
        btn.disabled = false;
        btn.textContent = "🎁 Участвовать!";
        alert("Не получилось отправить 😔 Попробуй ещё раз чуть позже.");
      });
  });

  function finish() {
    const btn = document.getElementById("submitBtn");
    btn.disabled = false;
    btn.textContent = "🎁 Участвовать!";
    form.reset();
    overlay.classList.add("on");
    confetti(innerWidth / 2, innerHeight * 0.45);
    setTimeout(() => confetti(innerWidth * 0.2, innerHeight * 0.3), 350);
    setTimeout(() => confetti(innerWidth * 0.8, innerHeight * 0.3), 700);
    showStep(0, true);
  }

  window.closeModal = function () {
    overlay.classList.remove("on");
    document.getElementById("form").scrollIntoView({ behavior: "smooth" });
  };
  overlay.addEventListener("click", e => { if (e.target === overlay) window.closeModal(); });

  // старт диалога
  showStep(0);
})();
