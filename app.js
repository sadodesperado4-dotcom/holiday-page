/* =========================================================
   🎄 Новогодний розыгрыш — логика сайта
   ========================================================= */
(function () {
  "use strict";
  const CFG = window.RaffleConfig || {};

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
      // волна: задержка растёт по очереди — свет «бежит» по гирлянде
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

  /* ---------- снег: падает и тает в сугробе ---------- */
  (function snow() {
    const c = document.getElementById("snow");
    if (!c) return;
    const ctx = c.getContext("2d");
    let W, H, flakes = [];
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const DRIFT = 105; // высота сугроба: здесь снежинки тают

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
        melt: 0 // 0 = летит, >0 = тает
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
        if (f.melt === 0 && f.y > H - DRIFT - 10) {
          f.melt = 1; // коснулась сугроба — начинает таять
        }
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
    const end = new Date(CFG.deadline || "2026-12-31T23:59:00+03:00").getTime();
    const el = { d: t("t-d"), h: t("t-h"), m: t("t-m"), s: t("t-s") };
    function t(id) { return document.getElementById(id); }
    function pad(n) { return String(n).padStart(2, "0"); }
    function tick() {
      let diff = Math.max(0, end - Date.now());
      const d = Math.floor(diff / 86400000); diff -= d * 86400000;
      const h = Math.floor(diff / 3600000); diff -= h * 3600000;
      const m = Math.floor(diff / 60000); diff -= m * 60000;
      const s = Math.floor(diff / 1000);
      el.d.textContent = pad(d); el.h.textContent = pad(h);
      el.m.textContent = pad(m); el.s.textContent = pad(s);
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
    const el = document.getElementById("cnt");
    if (!el || !CFG.endpoint) return;
    fetch(CFG.endpoint + "?action=count")
      .then(r => r.json())
      .then(d => { if (d && typeof d.count === "number") el.textContent = d.count; })
      .catch(() => {});
  })();

  /* ---------- валидация и отправка формы ---------- */
  const form = document.getElementById("joinForm");
  const overlay = document.getElementById("overlay");

  function setErr(fieldId, on) {
    const f = document.getElementById(fieldId);
    if (f) f.classList.toggle("err", !!on);
  }

  form.addEventListener("submit", function (e) {
    e.preventDefault();

    const name = form.name.value.trim();
    const contact = form.contact.value.trim();
    const pickup = form.pickup.value;
    const address = form.address.value.trim();
    const agree = document.getElementById("agree").checked;
    const agreeErr = document.getElementById("agreeErr");

    const bad = {
      name: !name,
      contact: !contact || contact.length < 3,
      pickup: !address
    };
    setErr("f-name", bad.name);
    setErr("f-contact", bad.contact);
    setErr("f-pickup", bad.pickup);
    agreeErr.style.display = agree ? "none" : "block";

    if (bad.name || bad.contact || bad.pickup || !agree) {
      const first = form.querySelector(".field.err input, .field.err textarea, .field.err select");
      if (first) first.focus();
      return;
    }

    const btn = document.getElementById("submitBtn");
    btn.disabled = true;
    btn.textContent = "Отправляем… 🎅";

    const payload = {
      name: name,
      contact: contact,
      pickup: pickup,
      address: address,
      ts: new Date().toLocaleString("ru-RU")
    };

    if (!CFG.endpoint) {
      // Режим демонстрации: приёмник ещё не настроен
      console.warn("config.js: не заполнен endpoint — заявка НЕ отправлена:", payload);
      finish(form);
      return;
    }

    fetch(CFG.endpoint, {
      method: "POST",
      // text/plain — чтобы браузер не спрашивал разрешение (CORS preflight)
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(payload)
    })
      .then(r => r.json())
      .then(d => {
        if (d && d.ok) finish(form);
        else throw new Error(d && d.error);
      })
      .catch(() => {
        btn.disabled = false;
        btn.textContent = "🎁 Участвовать!";
        alert("Не получилось отправить 😔 Попробуй ещё раз чуть позже.");
      });
  });

  ["name", "contact", "address"].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener("input", () => el.closest(".field").classList.remove("err"));
  });
  document.getElementById("agree").addEventListener("change", function () {
    document.getElementById("agreeErr").style.display = this.checked ? "none" : "block";
  });

  function finish(form) {
    const btn = document.getElementById("submitBtn");
    btn.disabled = false;
    btn.textContent = "🎁 Участвовать!";
    form.reset();
    overlay.classList.add("on");
    confetti(innerWidth / 2, innerHeight * 0.45);
    setTimeout(() => confetti(innerWidth * 0.2, innerHeight * 0.3), 350);
    setTimeout(() => confetti(innerWidth * 0.8, innerHeight * 0.3), 700);
  }

  window.closeModal = function () {
    overlay.classList.remove("on");
    document.getElementById("form").scrollIntoView({ behavior: "smooth" });
  };
  overlay.addEventListener("click", e => { if (e.target === overlay) window.closeModal(); });
})();
