/* ==========================================================================
   TAHA — پنل مدیریت
   ورود (ایمیل + رمز + Authenticator)، پروژه‌ها، تقویم شمسی/قمری، مدیریت مالی،
   خدمات، اطلاعات تماس، نظرات
   ========================================================================== */
(function () {
  "use strict";

  const { h, $, $$, toFa, toEn, money, dateTimeFa, dateShort, timeOf, isDone, HOUR, STATUS, statusPill, friendlyError, contactHref, TZ, TZ_OFFSET } = window.TAHA;
  const sb = window.TAHA.makeClient(true);

  // فقط ستون‌های لازم از دیتابیس خوانده می‌شود (توکن مرورگر کاربر هرگز به پنل نمی‌آید)
  const BOOKING_COLS = "id,tracking_code,full_name,phone,business_type,business_name,project_type,service_id,service_title,page_id,description,is_urgent,status,scheduled_at,price,approved_seen,schedule_seen_at,created_at,updated_at";
  const IDLE_MS = 30 * 60 * 1000;
  const ABS_MS = 12 * 60 * 60 * 1000;

  const loginView = $("#loginView");
  const appView = $("#appView");
  const viewEl = $("#adView");
  const tabsEl = $("#adTabs");

  const state = {
    tab: "projects", filter: "all", openCards: new Set(),
    bookings: [], services: [], contacts: [], reviews: [],
    calMode: (function () { try { return localStorage.getItem("taha_cal_mode") || "persian"; } catch (e) { return "persian"; } })(),
    calAnchor: null, calSelected: null, finRange: "week",
  };

  /* ---------- ابزارها ---------- */
  const ICON = {
    close: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>',
    tick: '<svg viewBox="0 0 16 16" width="14" height="14" fill="none"><path d="M2.5 8.5l3.5 3.5L13.5 4.5" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    bolt: '<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><path d="M13 2L4.5 13.5H11L10 22l8.5-11.5H12L13 2z"/></svg>',
    chip: '<svg viewBox="0 0 48 36" width="46" height="34" fill="none"><rect x="1" y="1" width="46" height="34" rx="7" fill="url(#chipg)" stroke="rgba(255,255,255,.35)"/><defs><linearGradient id="chipg" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#F3E2B0"/><stop offset="1" stop-color="#C9A24F"/></linearGradient></defs><path d="M1 12h14M1 24h14M33 12h14M33 24h14M15 1v34M33 1v34M15 18h18" stroke="rgba(80,55,10,.45)"/></svg>',
  };
  const icon = (n) => h("span", { class: "ico", html: ICON[n] });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  let toastTimer;
  function toast(msg, bad) {
    const t = $("#toast");
    t.textContent = msg;
    t.className = "toast show" + (bad ? " bad" : "");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (t.className = "toast"), 2800);
  }

  function modal(title, bodyNode, wide) {
    const closeBtn = h("button", { class: "modal-close", type: "button", "aria-label": "بستن", html: ICON.close });
    const body = h("div", { class: "modal-body" }, bodyNode);
    const dialog = h("dialog", { class: "modal" + (wide ? " modal-wide" : "") },
      h("div", { class: "modal-card" }, h("div", { class: "modal-head" }, h("h2", { text: title }), closeBtn), body));
    document.body.append(dialog);
    const close = () => dialog.close();
    closeBtn.addEventListener("click", close);
    dialog.addEventListener("click", (e) => { if (e.target === dialog) close(); });
    dialog.addEventListener("close", () => { document.body.classList.remove("no-scroll"); dialog.remove(); });
    document.body.classList.add("no-scroll");
    dialog.showModal();
    return { dialog, close };
  }

  function confirmBox(message, okText) {
    return new Promise((resolve) => {
      let answered = false;
      const done = (v) => { answered = true; m.close(); resolve(v); };
      const node = h("div", { class: "confirm" },
        h("p", { text: message }),
        h("div", { class: "confirm-actions" },
          h("button", { class: "ad-btn ad-btn-danger", type: "button", text: okText || "بله، انجام شود", onclick: () => done(true) }),
          h("button", { class: "ad-btn ad-btn-ghost", type: "button", text: "انصراف", onclick: () => done(false) })));
      const m = modal("تأیید", node);
      m.dialog.addEventListener("close", () => { if (!answered) resolve(false); });
    });
  }

  /** پنجره‌ی فرم عمومی برای خدمات / تماس */
  function formModal(title, fields, initial, onSave) {
    const inputs = {};
    const form = h("form", { class: "ad-form", novalidate: true });
    const grid = h("div", { class: "form-grid" });
    fields.forEach((f) => {
      let ctl;
      const val = initial[f.key];
      if (f.type === "textarea") ctl = h("textarea", { rows: "5", id: "f_" + f.key, placeholder: f.placeholder || null }, "");
      else if (f.type === "select") ctl = h("select", { id: "f_" + f.key }, f.options.map((o) => h("option", { value: o[0], text: o[1] })));
      else if (f.type === "switch") ctl = h("input", { type: "checkbox", id: "f_" + f.key });
      else ctl = h("input", { type: f.type || "text", id: "f_" + f.key, placeholder: f.placeholder || null, dir: f.ltr ? "ltr" : null, inputmode: f.type === "number" ? "numeric" : null });
      if (f.type === "switch") ctl.checked = !!val; else ctl.value = val === undefined || val === null ? "" : val;
      inputs[f.key] = ctl;
      if (f.type === "switch") {
        grid.append(h("label", { class: "switch-row field-full", for: "f_" + f.key }, ctl, h("span", { class: "switch", "aria-hidden": "true" }), h("span", { class: "switch-text" }, h("strong", { text: f.label }))));
      } else {
        grid.append(h("div", { class: "field" + (f.full ? " field-full" : "") }, h("label", { for: "f_" + f.key, text: f.label }), ctl, f.hint ? h("span", { class: "hint", text: f.hint }) : null));
      }
    });
    const err = h("div", { class: "form-status is-error" });
    const save = h("button", { class: "ad-btn ad-btn-primary", type: "submit", text: "ذخیره" });
    form.append(grid, err, h("div", { class: "confirm-actions" }, save, h("button", { class: "ad-btn ad-btn-ghost", type: "button", text: "انصراف", onclick: () => m.close() })));
    const m = modal(title, form, true);
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      err.textContent = "";
      const values = {};
      fields.forEach((f) => { values[f.key] = f.type === "switch" ? inputs[f.key].checked : inputs[f.key].value; });
      save.disabled = true;
      const msg = await onSave(values);
      save.disabled = false;
      if (msg) err.textContent = msg; else m.close();
    });
  }

  /* ======================================================================
     ورود: ایمیل + رمز + کد ۶ رقمی Authenticator
     ====================================================================== */
  function showLogin(content) {
    appView.hidden = true;
    loginView.hidden = false;
    loginView.replaceChildren(h("div", { class: "login-card" },
      h("img", { class: "login-logo", src: "assets/img/logo-admin-login.png", alt: "TAHA", width: "84", height: "84" }),
      content));
  }
  const errBox = () => h("div", { class: "form-status is-error", role: "alert" });
  const submitBtn = (text) => h("button", { class: "ad-btn ad-btn-primary ad-btn-block", type: "submit" }, h("span", { class: "btn-label", text }), h("span", { class: "btn-loading", "aria-hidden": "true" }));
  function busy(btn, on, text) { btn.disabled = on; btn.classList.toggle("is-loading", on); $(".btn-label", btn).textContent = on ? "لطفاً صبر کنید…" : text; }

  /* قفل سمت مرورگر (فقط تجربه کاربری؛ قفل واقعی سمت سرور در supabase.sql فعال می‌شود) */
  const FAIL_KEY = "taha_login_fails";
  function lockInfo() {
    try {
      const o = JSON.parse(sessionStorage.getItem(FAIL_KEY) || "{}");
      return { n: o.n || 0, first: o.first || 0, until: o.until || 0 };
    } catch (e) { return { n: 0, first: 0, until: 0 }; }
  }
  function isLocked() { return lockInfo().until > Date.now(); }
  function noteFail() {
    const o = lockInfo(); const now = Date.now();
    if (!o.first || now - o.first > 15 * 60 * 1000) { o.n = 0; o.first = now; }
    o.n += 1;
    if (o.n >= 5) { o.until = now + 15 * 60 * 1000; o.n = 0; o.first = 0; }
    try { sessionStorage.setItem(FAIL_KEY, JSON.stringify(o)); } catch (e) { /* */ }
  }
  function clearFails() { try { sessionStorage.removeItem(FAIL_KEY); } catch (e) { /* */ } }
  const LOCK_MSG = "تلاش‌های ناموفق زیاد بود. چند دقیقه بعد دوباره امتحان کنید.";

  function stepCredentials(prefillError) {
    const email = h("input", { type: "email", id: "lg_email", autocomplete: "username", dir: "ltr", placeholder: "email@example.com", required: true });
    const pass = h("input", { type: "password", id: "lg_pass", autocomplete: "current-password", dir: "ltr", placeholder: "••••••••", required: true });
    const err = errBox(); err.textContent = prefillError || "";
    const btn = submitBtn("ورود");
    const form = h("form", { novalidate: true },
      h("h1", { text: "ورود به پنل مدیریت" }), h("p", { class: "login-sub", text: "ایمیل و رمز عبور خود را وارد کنید." }),
      h("div", { class: "field" }, h("label", { for: "lg_email", text: "ایمیل" }), email),
      h("div", { class: "field" }, h("label", { for: "lg_pass", text: "رمز عبور" }), pass),
      err, btn);
    form.addEventListener("submit", async (e) => {
      e.preventDefault(); err.textContent = "";
      if (isLocked()) { err.textContent = LOCK_MSG; return; }
      if (!email.value.trim() || !pass.value) { err.textContent = "ایمیل و رمز عبور را وارد کنید."; return; }
      busy(btn, true, "ورود");
      try {
        const { error } = await sb.auth.signInWithPassword({ email: email.value.trim(), password: pass.value });
        if (error) throw error;
        await afterPassword();
      } catch (ex) {
        await sb.auth.signOut({ scope: "local" }).catch(() => {});
        if (!/fetch|network/i.test(String(ex && ex.message))) noteFail();
        err.textContent = isLocked() ? LOCK_MSG : /fetch|network/i.test(String(ex.message)) ? friendlyError(ex) : "ایمیل یا رمز عبور درست نیست، یا دسترسی ندارید.";
        busy(btn, false, "ورود");
      }
    });
    showLogin(form);
  }

  async function afterPassword() {
    const { data: ok, error } = await sb.rpc("is_admin_email");
    if (error || !ok) { await sb.auth.signOut(); stepCredentials("ایمیل یا رمز عبور درست نیست، یا دسترسی ندارید."); return; }
    const { data: lv } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
    if (lv && lv.currentLevel === "aal2") return enterApp();
    const { data: fac } = await sb.auth.mfa.listFactors();
    const verified = fac && fac.totp && fac.totp[0];
    if (verified) return stepCode(verified.id);
    return stepEnroll();
  }

  function codeInput() {
    return h("input", { type: "text", id: "lg_code", class: "code-input", inputmode: "numeric", autocomplete: "one-time-code", maxlength: "6", dir: "ltr", placeholder: "••••••" });
  }

  function stepCode(factorId) {
    const code = codeInput();
    const err = errBox(); const btn = submitBtn("تأیید و ورود");
    const out = h("button", { class: "ad-link", type: "button", text: "ورود با حساب دیگر", onclick: async () => { await sb.auth.signOut({ scope: "global" }).catch(() => {}); stepCredentials(); } });
    const form = h("form", { novalidate: true },
      h("h1", { text: "تأیید هویت" }), h("p", { class: "login-sub", text: "کد ۶ رقمی برنامه Authenticator را وارد کنید." }),
      h("div", { class: "field" }, h("label", { for: "lg_code", text: "کد ۶ رقمی" }), code), err, btn, h("div", { class: "login-foot" }, out));
    form.addEventListener("submit", async (e) => {
      e.preventDefault(); err.textContent = "";
      const c = toEn(code.value).replace(/\D/g, "");
      if (isLocked()) { err.textContent = LOCK_MSG; return; }
      if (c.length !== 6) { err.textContent = "کد باید ۶ رقم باشد."; return; }
      busy(btn, true, "تأیید و ورود");
      const { error } = await sb.auth.mfa.challengeAndVerify({ factorId, code: c });
      if (error) { noteFail(); err.textContent = isLocked() ? LOCK_MSG : "کد درست نیست یا منقضی شده است. دوباره تلاش کنید."; busy(btn, false, "تأیید و ورود"); code.value = ""; code.focus(); return; }
      clearFails();
      await enterApp();
    });
    showLogin(form);
    code.focus();
  }

  /** فقط بار اول: نمایش کلید برای ثبت در برنامه Authenticator */
  async function stepEnroll() {
    showLogin(h("div", { class: "list-loading" }, h("span", { class: "spinner" }), "در حال آماده‌سازی…"));
    const { data: fac } = await sb.auth.mfa.listFactors();
    for (const f of (fac && fac.all) || []) {
      if (f.status !== "verified") await sb.auth.mfa.unenroll({ factorId: f.id });
    }
    const { data, error } = await sb.auth.mfa.enroll({ factorType: "totp", friendlyName: "TAHA-" + Date.now() });
    if (error || !data) { stepCredentials("ساخت کلید انجام نشد. دوباره تلاش کنید."); return; }
    const secret = data.totp.secret;
    const copy = h("button", { class: "mini-btn", type: "button", text: "کپی کلید" });
    copy.addEventListener("click", () => { if (navigator.clipboard) navigator.clipboard.writeText(secret).then(() => { copy.textContent = "کپی شد ✓"; setTimeout(() => (copy.textContent = "کپی کلید"), 1600); }); });
    const code = codeInput(); const err = errBox(); const btn = submitBtn("تأیید و ورود");
    const qr = h("img", { class: "qr", alt: "QR", src: data.totp.qr_code, width: "180", height: "180" });
    const form = h("form", { novalidate: true },
      h("h1", { text: "فعال‌سازی Authenticator" }),
      h("p", { class: "login-sub", text: "این کلید فقط همین یک بار نمایش داده می‌شود. آن را در برنامه Authenticator وارد کنید (افزودن حساب ← وارد کردن کلید)." }),
      h("div", { class: "secret-box" }, h("code", { dir: "ltr", text: secret }), copy),
      h("a", { class: "ad-link open-app", href: data.totp.uri }, "باز کردن مستقیم در برنامه Authenticator"),
      h("details", { class: "rules-box" }, h("summary", { text: "اسکن با QR (اختیاری)" }), h("div", { class: "qr-wrap" }, qr)),
      h("div", { class: "field" }, h("label", { for: "lg_code", text: "کد ۶ رقمی نمایش‌داده‌شده در برنامه" }), code), err, btn);
    form.addEventListener("submit", async (e) => {
      e.preventDefault(); err.textContent = "";
      const c = toEn(code.value).replace(/\D/g, "");
      if (c.length !== 6) { err.textContent = "کد باید ۶ رقم باشد."; return; }
      busy(btn, true, "تأیید و ورود");
      const { error: ve } = await sb.auth.mfa.challengeAndVerify({ factorId: data.id, code: c });
      if (ve) { noteFail(); err.textContent = isLocked() ? LOCK_MSG : "کد درست نیست. ساعت گوشی را بررسی و دوباره تلاش کنید."; busy(btn, false, "تأیید و ورود"); code.value = ""; return; }
      clearFails();
      await enterApp();
    });
    showLogin(form);
  }

  async function init() {
    if (!sb) { showLogin(h("p", { class: "form-status is-error", text: "کتابخانه اتصال بارگذاری نشد." })); return; }
    const { data } = await sb.auth.getSession();
    if (!data || !data.session) return stepCredentials();
    try { await afterPassword(); } catch (e) { stepCredentials(); }
  }

  /* ======================================================================
     ورود به پنل و بارگذاری داده‌ها
     ====================================================================== */
  const TABS = [
    ["projects", "پروژه‌ها"], ["calendar", "تقویم"], ["finance", "مدیریت مالی"],
    ["services", "خدمات"], ["contacts", "اطلاعات تماس"], ["reviews", "نظرات"],
  ];

  async function enterApp() {
    const { data: ok } = await sb.rpc("is_admin");
    if (!ok) { await sb.auth.signOut(); stepCredentials("دسترسی مدیریت تأیید نشد."); return; }
    loginView.hidden = true; appView.hidden = false;
    startSessionGuards();
    await loadAll();
    renderTabs(); render();
    clearInterval(enterApp.timer);
    enterApp.timer = setInterval(poll, 30000);
  }

  async function loadAll() {
    const [b, s, c, r] = await Promise.all([
      sb.from("bookings").select(BOOKING_COLS).order("created_at", { ascending: false }),
      sb.from("services").select("*").order("sort_order", { ascending: true }),
      sb.from("contact_links").select("*").order("sort_order", { ascending: true }),
      sb.from("reviews").select("*").order("created_at", { ascending: false }),
    ]);
    if (b.error && /JWT|aal|permission|PGRST/i.test(b.error.message || "")) { toast("نشست منقضی شده؛ دوباره وارد شوید.", true); return endSession(); }
    state.bookings = b.data || []; state.services = s.data || []; state.contacts = c.data || []; state.reviews = r.data || [];
  }

  async function poll() {
    if (document.hidden || appView.hidden) return;
    const ae = document.activeElement;
    if (ae && viewEl.contains(ae) && /INPUT|TEXTAREA|SELECT/.test(ae.tagName)) return;
    if (document.querySelector("dialog[open]")) return;
    const { data } = await sb.from("bookings").select(BOOKING_COLS).order("created_at", { ascending: false });
    if (data) { state.bookings = data; renderTabs(); render(); }
  }

  /* پایان خودکار نشست: ۳۰ دقیقه بی‌فعالیتی یا ۱۲ ساعت از ورود */
  let lastActive = Date.now();
  ["pointerdown", "keydown", "touchstart"].forEach((ev) => document.addEventListener(ev, () => { lastActive = Date.now(); }, { passive: true }));
  async function endSession(message) {
    clearInterval(enterApp.timer); clearInterval(startSessionGuards.timer);
    try { sessionStorage.removeItem("taha_login_at"); } catch (e) { /* */ }
    // خروج سراسری: توکن‌های رفرش روی سرور باطل می‌شوند
    await sb.auth.signOut({ scope: "global" }).catch(() => {});
    state.bookings = []; state.services = []; state.contacts = []; state.reviews = [];
    viewEl.replaceChildren();
    stepCredentials(message);
  }
  function startSessionGuards() {
    let at = 0;
    try { at = Number(sessionStorage.getItem("taha_login_at")) || 0; } catch (e) { /* */ }
    if (!at || Date.now() - at > ABS_MS) { at = Date.now(); try { sessionStorage.setItem("taha_login_at", String(at)); } catch (e) { /* */ } }
    lastActive = Date.now();
    clearInterval(startSessionGuards.timer);
    startSessionGuards.timer = setInterval(() => {
      if (appView.hidden) return;
      if (Date.now() - lastActive > IDLE_MS) endSession("نشست به‌دلیل عدم فعالیت بسته شد. دوباره وارد شوید.");
      else if (Date.now() - at > ABS_MS) endSession("زمان نشست تمام شد. دوباره وارد شوید.");
    }, 30000);
  }
  $("#logoutBtn").addEventListener("click", () => endSession());
  sb && sb.auth.onAuthStateChange((ev) => { if (ev === "SIGNED_OUT" && appView.hidden === false) { appView.hidden = true; stepCredentials(); } });

  function renderTabs() {
    const queued = state.bookings.filter((b) => b.status === "queued").length;
    const pending = state.reviews.filter((r) => !r.is_approved).length;
    tabsEl.replaceChildren(...TABS.map(([key, label]) => {
      const n = key === "projects" ? queued : key === "reviews" ? pending : 0;
      return h("button", { class: "ad-tab" + (state.tab === key ? " active" : ""), type: "button", "aria-current": state.tab === key ? "page" : null, onclick: () => { state.tab = key; renderTabs(); render(); viewEl.scrollIntoView({ block: "start" }); } },
        label, n ? h("span", { class: "tab-badge", text: toFa(n) }) : null);
    }));
  }

  function render() {
    const fn = { projects: viewProjects, calendar: viewCalendar, finance: viewFinance, services: viewServices, contacts: viewContacts, reviews: viewReviews }[state.tab];
    viewEl.replaceChildren(fn());
  }

  async function update(table, id, patch) {
    const { data, error } = await sb.from(table).update(patch).eq("id", id).select(table === "bookings" ? BOOKING_COLS : "*").maybeSingle();
    if (error || !data) { toast("ذخیره نشد؛ نشست شما ممکن است منقضی شده باشد.", true); return null; }
    const list = state[{ bookings: "bookings", services: "services", contact_links: "contacts", reviews: "reviews" }[table]];
    const i = list.findIndex((x) => x.id === id);
    if (i >= 0) list[i] = data;
    return data;
  }

  /* ======================================================================
     تاریخ و تقویم (شمسی / قمری)
     ====================================================================== */
  const CAL = { persian: "fa-IR-u-ca-persian-nu-latn", islamic: "fa-IR-u-ca-islamic-umalqura-nu-latn" };
  const fmtCache = {};
  function partsOf(date, mode) {
    const f = fmtCache[mode] || (fmtCache[mode] = new Intl.DateTimeFormat(CAL[mode], { timeZone: "UTC", year: "numeric", month: "numeric", day: "numeric" }));
    const o = {};
    f.formatToParts(date).forEach((p) => { if (["year", "month", "day"].includes(p.type)) o[p.type[0]] = parseInt(p.value, 10); });
    return o;
  }
  const dayFmt = new Intl.DateTimeFormat("en-CA", { timeZone: TZ });
  const dayKey = (iso) => dayFmt.format(new Date(iso));
  const todayKey = () => dayFmt.format(new Date());
  const keyDate = (k) => new Date(k + "T12:00:00Z");
  const isoKey = (d) => d.toISOString().slice(0, 10);
  const addDays = (d, n) => new Date(d.getTime() + n * 86400000);
  const WEEKDAYS = ["ش", "ی", "د", "س", "چ", "پ", "ج"];
  const PERSIAN_MONTHS = ["فروردین", "اردیبهشت", "خرداد", "تیر", "مرداد", "شهریور", "مهر", "آبان", "آذر", "دی", "بهمن", "اسفند"];

  function label(date, cal, withWeekday, withYear) {
    const f = new Intl.DateTimeFormat(cal === "islamic" ? "fa-IR-u-ca-islamic-umalqura" : "fa-IR-u-ca-persian", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long", year: "numeric" });
    const o = {}; f.formatToParts(date).forEach((p) => { o[p.type] = p.value; });
    return (withWeekday ? o.weekday + " " : "") + o.day + " " + o.month + (withYear === false ? "" : " " + o.year);
  }
  function monthInfo(mode, ref) {
    const p = partsOf(ref, mode);
    const first = addDays(ref, -(p.d - 1));
    const days = [];
    for (let c = first; ; c = addDays(c, 1)) {
      const q = partsOf(c, mode);
      if (q.m !== p.m || days.length > 31) break;
      days.push({ d: q.d, key: isoKey(c) });
    }
    const lb = label(first, mode, false).split(" "); const title = lb[1] + " " + lb[2];
    return { first, days, title, offset: (first.getUTCDay() + 1) % 7 };
  }

  function countsMap() {
    const m = {};
    state.bookings.forEach((b) => { if (b.scheduled_at && b.status !== "rejected") { const k = dayKey(b.scheduled_at); m[k] = (m[k] || 0) + 1; } });
    return m;
  }

  /** تقویم ماهانه‌ی قابل استفاده در تب تقویم و پنجره‌ی زمان‌بندی */
  function monthGrid(opts) {
    const wrap = h("div", { class: "cal" });
    const draw = () => {
      const info = monthInfo(state.calMode, state.calAnchor);
      const counts = countsMap(); const today = todayKey();
      const head = h("div", { class: "cal-head" },
        h("button", { class: "cal-nav", type: "button", "aria-label": "ماه قبل", text: "›", onclick: () => { state.calAnchor = addDays(info.first, -1); draw(); } }),
        h("strong", { class: "cal-title", text: info.title }),
        h("button", { class: "cal-nav", type: "button", "aria-label": "ماه بعد", text: "‹", onclick: () => { state.calAnchor = addDays(info.first, info.days.length); draw(); } }));
      const modeSw = h("div", { class: "seg seg-sm", role: "group", "aria-label": "نوع تقویم" },
        ...[["persian", "شمسی"], ["islamic", "قمری"]].map(([k, l]) => h("button", { type: "button", class: state.calMode === k ? "on" : "", text: l, onclick: () => { state.calMode = k; try { localStorage.setItem("taha_cal_mode", k); } catch (e) { /* */ } draw(); if (opts.onMode) opts.onMode(); } })));
      const grid = h("div", { class: "cal-grid" }, WEEKDAYS.map((w, i) => h("span", { class: "cal-wd" + (i === 6 ? " fri" : ""), text: w })));
      for (let i = 0; i < info.offset; i++) grid.append(h("span", { class: "cal-cell empty" }));
      info.days.forEach((day) => {
        const n = counts[day.key] || 0;
        const cls = "cal-cell c" + Math.min(n, 3) + (day.key === today ? " today" : "") + (day.key === opts.selected() ? " sel" : "") + (day.key < today ? " past" : "");
        grid.append(h("button", { type: "button", class: cls, title: n ? toFa(n) + " پروژه" : "خالی", onclick: () => { opts.onSelect(day.key); draw(); } },
          h("span", { class: "dn", text: toFa(day.d) }), n ? h("span", { class: "cnt", text: toFa(n) }) : null));
      });
      wrap.replaceChildren(h("div", { class: "cal-top" }, modeSw, h("button", { class: "ad-btn ad-btn-ghost ad-btn-sm", type: "button", text: "امروز", onclick: () => { state.calAnchor = keyDate(today); opts.onSelect(today); draw(); } })), head, grid,
        h("div", { class: "cal-legend" }, h("span", {}, h("i", { class: "lg c0" }), "خالی"), h("span", {}, h("i", { class: "lg c1" }), "۱ پروژه"), h("span", {}, h("i", { class: "lg c2" }), "۲ پروژه"), h("span", {}, h("i", { class: "lg c3" }), "۳ پروژه یا بیشتر")));
    };
    if (!state.calAnchor) state.calAnchor = keyDate(todayKey());
    draw();
    return wrap;
  }

  /* ======================================================================
     پروژه‌ها
     ====================================================================== */
  function groupRank(b) { return isDone(b) ? 2 : b.is_urgent ? 0 : 1; }
  function sortedBookings() {
    return state.bookings.slice().sort((a, b) => groupRank(a) - groupRank(b) || new Date(b.created_at) - new Date(a.created_at));
  }

  function viewProjects() {
    const all = sortedBookings();
    const filters = [
      ["all", "همه", () => true], ["urgent", "عجله دارم", (b) => b.is_urgent && !isDone(b)],
      ["queued", "در صف انتظار", (b) => b.status === "queued"], ["reviewing", "در حال بررسی", (b) => b.status === "reviewing"],
      ["approved", "تایید شده", (b) => b.status === "approved" && !isDone(b)], ["rejected", "رد شده", (b) => b.status === "rejected"],
      ["done", "انجام شده", (b) => isDone(b)],
    ];
    const active = filters.find((f) => f[0] === state.filter) || filters[0];
    const chips = h("div", { class: "chips" }, filters.map(([k, l, fn]) =>
      h("button", { type: "button", class: "chip-btn" + (state.filter === k ? " on" : ""), onclick: () => { state.filter = k; render(); } }, l, h("em", { text: toFa(all.filter(fn).length) }))));
    const list = all.filter(active[2]);
    return h("div", {}, chips, list.length
      ? h("div", { class: "pgrid" }, list.map(projectCard))
      : h("div", { class: "empty-state" }, h("p", { text: "پروژه‌ای در این بخش وجود ندارد." })));
  }

  function ticks(b) {
    if (!b.scheduled_at) return null;
    const seen = !!b.schedule_seen_at;
    return h("span", { class: "ticks" + (seen ? " seen" : ""), title: seen ? "کاربر زمان را دید" : "برای کاربر ارسال شد (هنوز دیده نشده)" },
      h("span", { html: ICON.tick }), seen ? h("span", { html: ICON.tick }) : null);
  }

  /** شماره تماس به‌صورت پیش‌فرض ماسک است و با دکمه «نمایش» دیده می‌شود */
  function phoneBlock(phone) {
    const wrap = h("div", { class: "pc-phone-wrap" });
    const masked = h("span", { class: "pc-phone", dir: "ltr", text: toFa(phone.slice(0, 4) + "***" + phone.slice(-4)) });
    const show = h("button", { class: "mini-btn", type: "button", text: "نمایش شماره" });
    show.addEventListener("click", () => wrap.replaceChildren(h("a", { class: "pc-phone", href: "tel:" + phone.replace(/^0/, "+98"), dir: "ltr", text: toFa(phone) })));
    wrap.append(masked, show);
    return wrap;
  }

  function projectCard(b) {
    const done = isDone(b);
    const isOpen = state.openCards.has(b.id);
    const cell = (k, v, ltr) => h("div", { class: "pc-cell" }, h("dt", { text: k }), h("dd", { dir: ltr && v ? "ltr" : null, text: v || "—" }));
    const seg = h("div", { class: "seg status-seg", role: "group", "aria-label": "تغییر وضعیت" },
      Object.keys(STATUS).map((k) => h("button", { type: "button", class: "s-" + STATUS[k].tone + (b.status === k ? " on" : ""), text: STATUS[k].label,
        onclick: async () => { if (b.status === k) return; if (await update("bookings", b.id, { status: k })) { toast("وضعیت تغییر کرد"); renderTabs(); render(); } } })));
    const delBtn = h("button", { class: "ad-btn ad-btn-danger-ghost ad-btn-sm", type: "button", text: "حذف",
      onclick: async () => { if (!(await confirmBox("این پروژه برای همیشه حذف شود؟", "حذف"))) return; const { error } = await sb.from("bookings").delete().eq("id", b.id); if (error) return toast("حذف نشد", true); state.bookings = state.bookings.filter((x) => x.id !== b.id); renderTabs(); render(); toast("حذف شد"); } });

    const details = h("div", { class: "pc-details" }, h("div", { class: "pc-details-in" },
      h("dl", { class: "pc-grid" },
        cell("نوع کسب‌وکار", b.business_type), cell("نام کسب‌وکار", b.business_name), cell("آیدی پیج/کانال", b.page_id, true),
        cell("ثبت درخواست", dateShort(b.created_at)), cell("کد پیگیری", b.tracking_code, true)),
      b.description ? h("p", { class: "pc-desc", text: b.description }) : null,
      seg,
      h("div", { class: "pc-time" },
        h("div", {}, h("small", { text: "زمان مشاوره" }), h("strong", { text: b.scheduled_at ? dateTimeFa(b.scheduled_at) : "هنوز تعیین نشده" })),
        h("button", { class: "ad-btn ad-btn-accent ad-btn-sm", type: "button", text: b.scheduled_at ? "تغییر زمان" : "تعیین زمان", onclick: () => openScheduler(b) })),
      h("div", { class: "pc-foot" }, delBtn)));
    details.inert = !isOpen;

    const card = h("article", { class: "pcard st-" + b.status + (b.is_urgent && !done ? " urgent" : "") + (done ? " is-done" : "") + (isOpen ? " is-open" : "") });
    const toggle = h("button", { class: "pc-toggle", type: "button", "aria-expanded": String(isOpen), "aria-label": "نمایش جزئیات پروژه" }, h("span", { class: "chev", "aria-hidden": "true" }));
    const flip = () => {
      const open = !card.classList.contains("is-open");
      card.classList.toggle("is-open", open);
      toggle.setAttribute("aria-expanded", String(open));
      details.inert = !open;
      if (open) state.openCards.add(b.id); else state.openCards.delete(b.id);
    };
    toggle.addEventListener("click", flip);

    const summary = h("div", { class: "pc-summary" },
      h("div", { class: "pc-row" },
        h("div", { class: "pc-name" }, h("h3", { text: b.full_name }), ticks(b)),
        h("div", { class: "pc-svc" }, h("small", { text: "خدمت" }), h("strong", { text: b.service_title }))),
      h("div", { class: "pc-row pc-row-2" },
        phoneBlock(b.phone),
        h("div", { class: "pc-state" }, statusPill(b.status), done ? h("div", { class: "stamp" }, h("span", { text: "انجام شد" })) : null, toggle)));
    // کلیک روی خود کارت (نه روی دکمه‌ها و لینک‌ها) جزئیات را باز/بسته می‌کند
    summary.addEventListener("click", (e) => { if (!e.target.closest("a, button")) flip(); });

    if (b.is_urgent && !done) card.append(h("div", { class: "urgent-ribbon" }, icon("bolt"), "عجله دارم"));
    card.append(summary, details);
    return card;
  }

  function openScheduler(b) {
    let selected = b.scheduled_at ? dayKey(b.scheduled_at) : todayKey();
    state.calAnchor = keyDate(selected);
    const timeVal = b.scheduled_at ? timeOf(b.scheduled_at).replace(/[۰-۹]/g, (d) => "۰۱۲۳۴۵۶۷۸۹".indexOf(d)) : "10:00";
    const time = h("input", { type: "time", id: "sch_time", value: timeVal, step: "300" });
    const err = h("div", { class: "form-status is-error" });
    const pick = h("div", { class: "sch-pick" });
    const paint = () => (pick.textContent = "روز انتخابی: " + label(keyDate(selected), "persian", true));
    paint();
    const grid = monthGrid({ selected: () => selected, onSelect: (k) => { selected = k; paint(); } });
    const save = h("button", { class: "ad-btn ad-btn-primary", type: "button", text: "ذخیره زمان" });
    const body = h("div", {}, h("p", { class: "modal-lead", text: b.full_name + " · " + b.service_title }), grid, pick,
      h("div", { class: "field sch-time" }, h("label", { for: "sch_time", text: "ساعت شروع (جلسه یک ساعته است)" }), time), err,
      h("div", { class: "confirm-actions" }, save, h("button", { class: "ad-btn ad-btn-ghost", type: "button", text: "انصراف", onclick: () => m.close() })));
    const m = modal("زمان مشاوره", body);
    save.addEventListener("click", async () => {
      err.textContent = "";
      if (!/^\d{2}:\d{2}$/.test(time.value)) { err.textContent = "ساعت را وارد کنید."; return; }
      const when = new Date(selected + "T" + time.value + ":00" + TZ_OFFSET);
      if (isNaN(when)) { err.textContent = "زمان معتبر نیست."; return; }
      const clash = state.bookings.find((x) => x.id !== b.id && x.scheduled_at && x.status !== "rejected" && Math.abs(new Date(x.scheduled_at) - when) < HOUR);
      if (clash && !(await confirmBox("این زمان با نوبت «" + clash.full_name + "» (" + dateTimeFa(clash.scheduled_at) + ") تداخل دارد. ادامه می‌دهید؟", "ادامه"))) return;
      save.disabled = true;
      const ok = await update("bookings", b.id, { scheduled_at: when.toISOString() });
      save.disabled = false;
      if (ok) { m.close(); toast("زمان مشاوره ذخیره شد"); renderTabs(); render(); }
    });
  }

  /* ======================================================================
     تقویم
     ====================================================================== */
  function viewCalendar() {
    const today = todayKey();
    const counts = countsMap();
    if (!state.calSelected) state.calSelected = today;
    const weekAhead = Object.keys(counts).filter((k) => k >= today && k <= isoKey(addDays(keyDate(today), 6))).reduce((s, k) => s + counts[k], 0);
    const unscheduled = state.bookings.filter((b) => !b.scheduled_at && b.status !== "rejected").length;
    const tiles = h("div", { class: "tiles" },
      h("div", { class: "tile" }, h("small", { text: "امروز" }), h("strong", { text: toFa(counts[today] || 0) }), h("span", { text: "پروژه" })),
      h("div", { class: "tile" }, h("small", { text: "۷ روز آینده" }), h("strong", { text: toFa(weekAhead) }), h("span", { text: "پروژه" })),
      h("div", { class: "tile warn" }, h("small", { text: "بدون زمان‌بندی" }), h("strong", { text: toFa(unscheduled) }), h("span", { text: "پروژه" })));
    const detail = h("div", { class: "cal-day" });
    const drawDetail = () => {
      const k = state.calSelected;
      const list = state.bookings.filter((b) => b.scheduled_at && b.status !== "rejected" && dayKey(b.scheduled_at) === k).sort((a, b) => new Date(a.scheduled_at) - new Date(b.scheduled_at));
      const title = label(keyDate(k), "persian", true);
      const alt = label(keyDate(k), "islamic", false);
      detail.replaceChildren(h("h3", { text: title }), h("p", { class: "muted", text: "قمری: " + alt }),
        list.length ? h("ul", { class: "day-list" }, list.map((b) => h("li", {}, h("strong", { class: "tm", text: timeOf(b.scheduled_at) }), h("div", { class: "day-who" }, h("b", { text: b.full_name }), h("span", { text: b.service_title })), h("div", { class: "day-st" }, statusPill(b.status), isDone(b) ? h("span", { class: "mini-done", text: "انجام شد" }) : null))))
          : h("p", { class: "free-day", text: "این روز خالی است و می‌توانید نوبت جدید بگذارید." }));
    };
    const grid = monthGrid({ selected: () => state.calSelected, onSelect: (k) => { state.calSelected = k; drawDetail(); } });
    drawDetail();
    return h("div", {}, tiles, h("div", { class: "cal-layout" }, h("div", { class: "ad-card" }, grid), h("div", { class: "ad-card" }, detail)));
  }

  /* ======================================================================
     مدیریت مالی
     ====================================================================== */
  const short = (n) => (n >= 1e6 ? toFa((n / 1e6).toFixed(1).replace(/\.0$/, "")) + "م" : n >= 1e3 ? toFa(Math.round(n / 1e3)) + "ه" : toFa(n));
  const price = (b) => Number(b.price) || 0;

  function financeData() {
    const done = state.bookings.filter((b) => isDone(b));
    const today = keyDate(todayKey());
    const weekStart = isoKey(addDays(today, -((today.getUTCDay() + 1) % 7)));
    const jp = partsOf(today, "persian");
    const rows = done.map((b) => { const key = dayKey(b.scheduled_at); return { b, key, j: partsOf(keyDate(key), "persian"), amt: price(b) }; });
    const agg = (fn) => rows.filter(fn).reduce((a, r) => ({ n: a.n + 1, s: a.s + r.amt }), { n: 0, s: 0 });
    return {
      rows, jp, today, weekStart,
      week: agg((r) => r.key >= weekStart), month: agg((r) => r.j.y === jp.y && r.j.m === jp.m), year: agg((r) => r.j.y === jp.y), all: agg(() => true),
    };
  }

  function chartSeries(fd, range) {
    if (range === "week") {
      return Array.from({ length: 7 }, (_, i) => {
        const k = isoKey(addDays(keyDate(fd.weekStart), i));
        const sum = fd.rows.filter((r) => r.key === k).reduce((s, r) => s + r.amt, 0);
        return { label: WEEKDAYS[i], value: sum, title: label(keyDate(k), "persian", true, false) };
      });
    }
    if (range === "month") {
      const info = monthInfo("persian", keyDate(fd.today ? isoKey(fd.today) : todayKey()));
      return info.days.map((d) => ({ label: toFa(d.d), value: fd.rows.filter((r) => r.key === d.key).reduce((s, r) => s + r.amt, 0), title: toFa(d.d) + " " + PERSIAN_MONTHS[fd.jp.m - 1] }));
    }
    return PERSIAN_MONTHS.map((name, i) => ({ label: name, value: fd.rows.filter((r) => r.j.y === fd.jp.y && r.j.m === i + 1).reduce((s, r) => s + r.amt, 0), title: name + " " + toFa(fd.jp.y) }));
  }

  function barChart(series, readout) {
    const W = 640, H = 250, pt = 14, pb = 34, pr = 44, pl = 8;
    const max = Math.max(...series.map((s) => s.value), 1);
    const niceMax = Math.pow(10, Math.floor(Math.log10(max))) * Math.ceil(max / Math.pow(10, Math.floor(Math.log10(max))));
    const ch = H - pt - pb, bw = (W - pl - pr) / series.length, gap = Math.min(10, bw * 0.28);
    const ns = "http://www.w3.org/2000/svg";
    const el = (n, a) => { const e = document.createElementNS(ns, n); Object.entries(a || {}).forEach(([k, v]) => (k === "style" ? (e.style.cssText = v) : e.setAttribute(k, v))); return e; };
    const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, class: "chart-svg", role: "img", "aria-label": "نمودار سود" });
    const defs = el("defs"); const g = el("linearGradient", { id: "barg", x1: "0", y1: "0", x2: "0", y2: "1" });
    g.append(el("stop", { offset: "0", "stop-color": "#6C93F5" }), el("stop", { offset: "1", "stop-color": "#1C44A8" })); defs.append(g); svg.append(defs);
    for (let i = 0; i <= 4; i++) {
      const y = pt + ch - (ch * i) / 4;
      svg.append(el("line", { x1: pl, x2: W - pr + 6, y1: y, y2: y, class: "grid" }));
      const t = el("text", { x: W - pr + 12, y: y + 4, class: "ylab" }); t.textContent = short((niceMax * i) / 4); svg.append(t);
    }
    const skip = series.length > 20 ? 3 : series.length > 12 ? 2 : 1;
    series.forEach((s, i) => {
      const x = W - pr - (i + 1) * bw + gap / 2, w = bw - gap, hgt = s.value ? Math.max((s.value / niceMax) * ch, 3) : 0;
      const grp = el("g", { class: "bar-g", tabindex: "0" });
      grp.append(el("rect", { x: x - gap / 2, y: pt, width: bw, height: ch + pb - 10, fill: "transparent" }));
      if (hgt) grp.append(el("rect", { x, y: pt + ch - hgt, width: w, height: hgt, rx: Math.min(6, w / 2), fill: "url(#barg)", class: "bar", style: `animation-delay:${i * 28}ms` }));
      else grp.append(el("rect", { x: x + w / 2 - 2, y: pt + ch - 3, width: 4, height: 3, rx: 1.5, fill: "#CBD5E6" }));
      if (i % skip === 0) { const lb = el("text", { x: x + w / 2, y: H - 12, class: "xlab", "text-anchor": "middle" }); lb.textContent = s.label; svg.append(lb); }
      const show = () => { readout.replaceChildren(h("span", { text: s.title }), h("strong", { text: money(s.value) + " تومان" })); svg.querySelectorAll(".bar-g").forEach((n) => n.classList.remove("on")); grp.classList.add("on"); };
      grp.addEventListener("pointerenter", show); grp.addEventListener("click", show); grp.addEventListener("focus", show);
      svg.append(grp);
    });
    return svg;
  }

  function donut(fd) {
    const by = {};
    fd.rows.forEach((r) => { by[r.b.service_title] = (by[r.b.service_title] || 0) + r.amt; });
    const items = Object.entries(by).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
    const total = items.reduce((s, [, v]) => s + v, 0);
    if (!total) return h("p", { class: "muted", text: "پس از ثبت مبلغ پروژه‌ها، سهم هر خدمت اینجا نمایش داده می‌شود." });
    const colors = ["#1C44A8", "#3A6BEA", "#16A06B", "#E8B44F", "#6C93F5", "#0A0F1C"];
    const ns = "http://www.w3.org/2000/svg"; const R = 54, C = 2 * Math.PI * R;
    const svg = document.createElementNS(ns, "svg"); svg.setAttribute("viewBox", "0 0 140 140"); svg.setAttribute("class", "donut");
    let off = 0;
    items.forEach(([, v], i) => {
      const c = document.createElementNS(ns, "circle"); const len = (v / total) * C;
      [["cx", 70], ["cy", 70], ["r", R], ["fill", "none"], ["stroke", colors[i % colors.length]], ["stroke-width", 18], ["stroke-dasharray", `${Math.max(len - 2, 0)} ${C}`], ["stroke-dashoffset", -off], ["transform", "rotate(-90 70 70)"], ["class", "seg-c"]].forEach(([k, val]) => c.setAttribute(k, val));
      svg.append(c); off += len;
    });
    return h("div", { class: "donut-wrap" }, svg, h("ul", { class: "donut-legend" }, items.map(([name, v], i) => h("li", {}, h("i", { style: "background:" + colors[i % colors.length] }), h("span", { text: name }), h("strong", { text: toFa(Math.round((v / total) * 100)) + "٪" })))));
  }

  function viewFinance() {
    const fd = financeData();
    const readout = h("div", { class: "chart-readout" }, h("span", { text: "روی یک ستون بزنید" }));
    const chartBox = h("div", { class: "chart-box" });
    const drawChart = () => { chartBox.replaceChildren(barChart(chartSeries(fd, state.finRange), readout)); };
    drawChart();
    const rangeSw = h("div", { class: "seg seg-sm", role: "group", "aria-label": "بازه نمودار" },
      [["week", "هفته"], ["month", "ماه"], ["year", "سال"]].map(([k, l]) => h("button", { type: "button", class: state.finRange === k ? "on" : "", text: l, onclick: (e) => { state.finRange = k; $$("button", rangeSw).forEach((x) => x.classList.remove("on")); e.currentTarget.classList.add("on"); readout.replaceChildren(h("span", { text: "روی یک ستون بزنید" })); drawChart(); } })));

    const card = h("div", { class: "bank-card" },
      h("div", { class: "bank-top" }, h("span", { html: ICON.chip }), h("img", { src: "assets/img/logo-admin-card.png", alt: "", width: "38", height: "38" })),
      h("small", { text: "مجموع سود" }), h("strong", { class: "bank-total", text: money(fd.all.s) }), h("span", { class: "bank-unit", text: "تومان" }),
      h("div", { class: "bank-foot" }, h("span", { text: "TAHA Analyzor" }), h("span", { text: toFa(fd.all.n) + " پروژه انجام‌شده" })));

    const tile = (label, a) => h("div", { class: "tile" }, h("small", { text: label }), h("strong", { text: money(a.s) }), h("span", { text: "تومان · " + toFa(a.n) + " پروژه" }));
    const tiles = h("div", { class: "tiles" }, tile("هفته جاری", fd.week), tile("ماه جاری", fd.month), tile("سال جاری", fd.year));

    const entries = fd.rows.slice().sort((a, b) => (a.b.price == null) - (b.b.price == null) || new Date(b.b.scheduled_at) - new Date(a.b.scheduled_at));
    const list = entries.length ? h("div", { class: "fin-list" }, entries.map(({ b }) => finEntry(b))) : h("div", { class: "empty-state" }, h("p", { text: "هنوز پروژه‌ای «انجام شد» نشده است. یک ساعت پس از زمان مشاوره، پروژه به‌صورت خودکار به اینجا اضافه می‌شود." }));

    return h("div", {}, h("div", { class: "fin-top" }, card, h("div", { class: "ad-card fin-donut" }, h("h3", { text: "سهم هر خدمت از سود" }), donut(fd))),
      tiles, h("div", { class: "ad-card" }, h("div", { class: "chart-head" }, h("h3", { text: "نمودار سود" }), rangeSw), readout, chartBox),
      h("h3", { class: "sec-title", text: "پروژه‌های انجام‌شده" }), list);
  }

  function finEntry(b) {
    const input = h("input", { type: "text", inputmode: "numeric", dir: "ltr", placeholder: "مبلغ (تومان)", "aria-label": "قیمت پروژه" });
    input.value = b.price != null ? money(b.price) : "";
    const btn = h("button", { class: "ad-btn ad-btn-accent ad-btn-sm", type: "button", text: "ثبت" });
    const save = async () => {
      const raw = toEn(input.value).replace(/[^\d]/g, "");
      if (raw === "") return toast("مبلغ را وارد کنید", true);
      btn.disabled = true;
      const ok = await update("bookings", b.id, { price: Number(raw) });
      btn.disabled = false;
      if (ok) { toast("مبلغ ثبت شد"); render(); }
    };
    btn.addEventListener("click", save);
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); save(); } });
    input.addEventListener("input", () => { const r = toEn(input.value).replace(/[^\d]/g, ""); input.value = r ? money(r) : ""; });
    return h("article", { class: "fin-card" + (b.price == null ? " needs" : "") },
      h("div", { class: "fc-info" }, h("h4", { text: b.service_title }), h("p", { text: b.full_name }), h("small", { text: dateTimeFa(b.scheduled_at) })),
      h("div", { class: "fc-price" }, b.price == null ? h("span", { class: "needs-tag", text: "مبلغ ثبت نشده" }) : null, h("div", { class: "fc-row" }, input, btn)));
  }

  /* ======================================================================
     خدمات
     ====================================================================== */
  function serviceForm(s) {
    const init = s ? { ...s, features: (s.features || []).join("\n") } : { is_active: true, sort_order: state.services.length + 1, is_featured: false, features: "" };
    formModal(s ? "ویرایش خدمت" : "افزودن خدمت", [
      { key: "title", label: "عنوان خدمت", full: true }, { key: "subtitle", label: "توضیح کوتاه", full: true },
      { key: "price_text", label: "قیمت (متن)", placeholder: "۱٫۵ میلیون تومان" }, { key: "meta", label: "مدت و نوع", placeholder: "۱ ساعت · غیرحضوری" },
      { key: "features", label: "ویژگی‌ها (هر خط یک مورد)", type: "textarea", full: true },
      { key: "badge", label: "برچسب (مثلاً پیشنهاد ویژه)" }, { key: "sort_order", label: "ترتیب نمایش", type: "number" },
      { key: "is_featured", label: "خدمت ویژه (کارت تیره)", type: "switch" }, { key: "is_active", label: "نمایش در سایت", type: "switch" },
    ], init, async (v) => {
      if (!v.title.trim()) return "عنوان خدمت را وارد کنید.";
      const row = { title: v.title.trim(), subtitle: v.subtitle.trim(), price_text: v.price_text.trim(), meta: v.meta.trim(),
        features: v.features.split("\n").map((x) => x.trim()).filter(Boolean), badge: v.badge.trim(), sort_order: parseInt(toEn(v.sort_order), 10) || 0, is_featured: v.is_featured, is_active: v.is_active };
      if (s) { if (!(await update("services", s.id, row))) return "ذخیره نشد."; }
      else { const { data, error } = await sb.from("services").insert(row).select().single(); if (error) return "ذخیره نشد."; state.services.push(data); }
      state.services.sort((a, b) => a.sort_order - b.sort_order); toast("ذخیره شد"); render(); return null;
    });
  }

  function viewServices() {
    return h("div", {}, h("div", { class: "sec-bar" }, h("h3", { text: "خدمات سایت" }), h("button", { class: "ad-btn ad-btn-primary", type: "button", text: "+ افزودن خدمت", onclick: () => serviceForm(null) })),
      state.services.length ? h("div", { class: "pgrid" }, state.services.map((s) => h("article", { class: "ad-card svc" + (s.is_active ? "" : " off") },
        h("div", { class: "svc-head" }, h("h4", { text: s.title }), s.is_featured ? h("span", { class: "new-tag", text: s.badge || "ویژه" }) : null, s.is_active ? null : h("span", { class: "urgent-tag", text: "پنهان" })),
        h("p", { class: "muted", text: s.subtitle }), h("p", { class: "svc-price", text: s.price_text }), h("small", { class: "muted", text: s.meta }),
        h("ul", { class: "svc-feat" }, (s.features || []).map((f) => h("li", { text: f }))),
        h("div", { class: "pc-foot two" },
          h("button", { class: "ad-btn ad-btn-accent ad-btn-sm", type: "button", text: "ویرایش", onclick: () => serviceForm(s) }),
          h("button", { class: "ad-btn ad-btn-danger-ghost ad-btn-sm", type: "button", text: "حذف", onclick: async () => { if (!(await confirmBox("خدمت «" + s.title + "» حذف شود؟ نوبت‌های قبلی حفظ می‌شوند.", "حذف"))) return; const { error } = await sb.from("services").delete().eq("id", s.id); if (error) return toast("حذف نشد", true); state.services = state.services.filter((x) => x.id !== s.id); render(); toast("حذف شد"); } })))))
        : h("div", { class: "empty-state" }, h("p", { text: "خدمتی ثبت نشده است." })));
  }

  /* ======================================================================
     اطلاعات تماس
     ====================================================================== */
  const KINDS = [["phone", "شماره تماس"], ["email", "ایمیل"], ["telegram", "تلگرام"], ["instagram", "اینستاگرام"], ["other", "رسانه دیگر (لینک)"]];
  function contactForm(c) {
    formModal(c ? "ویرایش" : "افزودن راه ارتباطی / رسانه", [
      { key: "kind", label: "نوع", type: "select", options: KINDS }, { key: "label", label: "عنوان نمایشی", placeholder: "مثلاً لینکدین" },
      { key: "value", label: "مقدار (آیدی، شماره، ایمیل یا لینک)", ltr: true, full: true, hint: "برای تلگرام و اینستاگرام: @آیدی — برای رسانه دیگر: لینک کامل با https://" },
      { key: "sort_order", label: "ترتیب", type: "number" }, { key: "is_active", label: "نمایش در سایت", type: "switch" },
    ], c || { kind: "telegram", sort_order: state.contacts.length + 1, is_active: true, label: "", value: "" }, async (v) => {
      const val = v.value.trim();
      if (!val) return "مقدار را وارد کنید.";
      if (v.kind === "other" && !/^https?:\/\//i.test(val)) return "برای رسانه دیگر، لینک کامل با https:// وارد کنید.";
      if (v.kind === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(val)) return "ایمیل معتبر نیست.";
      if (v.kind === "phone" && !/^\+?[\d\s\-]{6,}$/.test(toEn(val))) return "شماره معتبر نیست.";
      const row = { kind: v.kind, label: v.label.trim() || (KINDS.find((k) => k[0] === v.kind) || [])[1] || "", value: v.kind === "phone" ? toEn(val) : val, sort_order: parseInt(toEn(v.sort_order), 10) || 0, is_active: v.is_active };
      if (c) { if (!(await update("contact_links", c.id, row))) return "ذخیره نشد."; }
      else { const { data, error } = await sb.from("contact_links").insert(row).select().single(); if (error) return "ذخیره نشد."; state.contacts.push(data); }
      state.contacts.sort((a, b) => a.sort_order - b.sort_order); toast("ذخیره شد"); render(); return null;
    });
  }
  function viewContacts() {
    return h("div", {}, h("div", { class: "sec-bar" }, h("h3", { text: "شماره تماس، ایمیل و رسانه‌ها" }), h("button", { class: "ad-btn ad-btn-primary", type: "button", text: "+ افزودن", onclick: () => contactForm(null) })),
      h("div", { class: "ad-card" }, state.contacts.length ? h("ul", { class: "ct-list" }, state.contacts.map((c) => h("li", { class: c.is_active ? "" : "off" },
        h("div", {}, h("strong", { text: c.label || c.kind }), h("span", { dir: "ltr", text: c.value }), c.is_active ? null : h("em", { text: "پنهان" })),
        h("div", { class: "ct-actions" },
          h("button", { class: "ad-btn ad-btn-accent ad-btn-sm", type: "button", text: "ویرایش", onclick: () => contactForm(c) }),
          h("button", { class: "ad-btn ad-btn-danger-ghost ad-btn-sm", type: "button", text: "حذف", onclick: async () => { if (!(await confirmBox("«" + (c.label || c.value) + "» حذف شود؟", "حذف"))) return; const { error } = await sb.from("contact_links").delete().eq("id", c.id); if (error) return toast("حذف نشد", true); state.contacts = state.contacts.filter((x) => x.id !== c.id); render(); toast("حذف شد"); } }))))) : h("p", { class: "muted", text: "موردی ثبت نشده است." })));
  }

  /* ======================================================================
     نظرات
     ====================================================================== */
  function viewReviews() {
    const sorted = state.reviews.slice().sort((a, b) => (a.is_approved - b.is_approved) || new Date(b.created_at) - new Date(a.created_at));
    return h("div", {}, h("div", { class: "sec-bar" }, h("h3", { text: "نظرات کاربران" })),
      sorted.length ? h("div", { class: "pgrid" }, sorted.map((r) => h("article", { class: "ad-card rv" + (r.is_approved ? "" : " pending") },
        h("div", { class: "svc-head" }, h("h4", { text: r.full_name }), r.is_approved ? h("span", { class: "new-tag", text: "نمایش داده می‌شود" }) : h("span", { class: "pill pill-amber", text: "در انتظار تأیید" })),
        h("div", { class: "stars" }, "★".repeat(r.stars), h("span", { class: "stars-off", text: "★".repeat(5 - r.stars) })),
        r.job ? h("small", { class: "muted", text: "شغل: " + r.job }) : null, h("p", { text: r.comment }), h("small", { class: "muted", text: dateShort(r.created_at) }),
        h("div", { class: "pc-foot two" },
          h("button", { class: "ad-btn ad-btn-sm " + (r.is_approved ? "ad-btn-ghost" : "ad-btn-accent"), type: "button", text: r.is_approved ? "پنهان کردن" : "تأیید و نمایش", onclick: async () => { if (await update("reviews", r.id, { is_approved: !r.is_approved })) { renderTabs(); render(); toast("انجام شد"); } } }),
          h("button", { class: "ad-btn ad-btn-danger-ghost ad-btn-sm", type: "button", text: "حذف", onclick: async () => { if (!(await confirmBox("این نظر حذف شود؟", "حذف"))) return; const { error } = await sb.from("reviews").delete().eq("id", r.id); if (error) return toast("حذف نشد", true); state.reviews = state.reviews.filter((x) => x.id !== r.id); renderTabs(); render(); toast("حذف شد"); } })))))
        : h("div", { class: "empty-state" }, h("p", { text: "نظری ثبت نشده است." })));
  }

  init();
})();
