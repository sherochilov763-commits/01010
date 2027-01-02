// cash-bot.js — Kassalar (166): naqd kassani UVIX botidan yuritish va kechki sanash.
//
//  Botga yozish (faqat rahbar va katta menejer, Telegram'i UVIX'ga ulangan bo'lsa):
//    «+1 200 000 UV-261209-002»  — buyurtmaga naqd to'lov
//    «+1 200 000 Aziz» / «+1 200 000 @aziz» — mijoz qidiriladi: ochiq buyurtmasiga to'lov yoki
//                                  «➕ Yangi mijoz + buyurtma» (narx → bosqich → menejer → kassa → tasdiq)
//    «+300 000»                  — «Kimdan?» → «Izoh?» (cash-ask.js); «+300 000 izoh» — qidiruv yoki «Boshqa kirim»
//    «300 000» (belgisiz)        — «Bu nima?»: kirim / material / boshqa rasxod
//    material rasxodi            — «Bu qaysi buyurtmaga?»
//    «-180 000 taksi»            — rasxod (turkum so'zdan taxmin qilinadi, o'zgartirsa bo'ladi)
//    /kassa                      — bugungi naqd hisobi va sanash tugmalari
//  183: pastdagi doimiy tugmalar «➖ Rasxod · ➕ Prixod · 💵 Kassa» + shablonlar (uvix:cashTemplates).
//    Kichik summalar savolsiz darhol yoziladi, ostida «↩ Bekor» (5 daqiqa), «⇄» (kassani almashtirish), «Turkum».
//    confirmOver (standart 2 mln) dan katta summa — hozirgidek «✓ Saqlash» bilan.
//  Hech narsa tugma bilan tasdiqlanmaguncha saqlanmaydi; bot summani o'zi o'ylab topmaydi (faqat yozilgan raqam).
//  Kechki sanash: har kuni settings.cashCountTime (standart 20:00, Toshkent) — «✓ Mos» yoki haqiqiy summa;
//  farq uvix:transfers'ga { kind: "count", diff } bo'lib yoziladi («Hisobsiz farq»). Ilovadagi «Sanash» ham shu yerga.
const crypto = require("crypto");
const { asOf, activeCloses, closedTill, nextMonth1, startFor, LINES, cashDay, computeKassa, confirmPays, pulStart, lineOfOrder, isFactPay, payType } = require("./cash-calc");
const { registerMonthClose, lockedFor, lockText } = require("./month-close");
const ins = require("./cash-insights");
const { createCashAsk } = require("./cash-ask");
const { createCashPay, monthPay, monthName } = require("./cash-pay");
const registerCashApp = require("./cash-app");

const TZ = "Asia/Tashkent";
const NAME = { UVIXPRINT: "UVIX", UVONYX: "ONYX" };
const STAGES = [["design", "🎨 Dizayn"], ["printing", "🖨 Pechat"], ["ready", "✅ Tayyor"]];
const SESSION_TTL = 30 * 60 * 1000;
const UNDO_MS = 5 * 60 * 1000;
const KEY_TPL = "uvix:cashTemplates";   // { items: [{ id, emoji, name, kind: "out"|"in", category, subcategory, amount|null, who? }], confirmOver }
const KEY_REC = "uvix:cashRecurring";    // 190: { items: [{ id, key, line, name, category, subcategory, note, day, amount, createdAt, createdBy, deletedAt? }], declined: { "line|key": 1 } }
const KEY_PROM = "uvix:cashPromises";    // 190: [{ id, orderId, orderNumber, customer, line, amount, date, baseIds, createdBy, createdAt, via, dropped? }]
const KEY_INS = "uvix:cashInsights";     // 190: { dismissed: { "line|date": 1 }, sent: { alertKey: iso } }
const KEY_STATE = "uvix:cashBotState";  // { use: {tplId: n}, amounts: {tplId: [..3]}, last: {empId: line}, menu: {empId: iso}, declined: {key: 1} }
const DEFAULT_TEMPLATES = [
  { id: "t-taksi", emoji: "🚕", name: "Taksi", kind: "out", category: "Logistika", subcategory: "Taxi", amount: null },
  { id: "t-benzin", emoji: "⛽", name: "Benzin", kind: "out", category: "Logistika", subcategory: "Transport", amount: null },
  { id: "t-material", emoji: "🧱", name: "Material", kind: "out", category: "Material", subcategory: "Boshqa material", amount: null },
  { id: "t-kraska", emoji: "🎨", name: "Kraska", kind: "out", category: "Kraska", subcategory: "Boshqa", amount: null },
  { id: "t-avans", emoji: "👷", name: "Avans", kind: "out", category: "Xodimlar", subcategory: "Avans", amount: null, who: true },
  { id: "t-kirim", emoji: "💼", name: "Boshqa kirim", kind: "in", category: "", subcategory: "", amount: null },
];
const MENU = { out: "➖ Rasxod", in: "➕ Prixod", kassa: "💵 Kassa" };
const MENU_KB = { keyboard: [[{ text: MENU.out }, { text: MENU.in }, { text: MENU.kassa }]], resize_keyboard: true, is_persistent: true };
// Shablonlar ro'yxatini tekshirish (sozlamadan keladi)
function cleanTemplates(v) {
  const s = (x, n) => String(x == null ? "" : x).trim().slice(0, n);
  const items = (Array.isArray(v?.items) ? v.items : []).slice(0, 24).map((t, i) => {
    const amount = Math.round(Number(t?.amount) || 0);
    return { id: s(t?.id, 24).replace(/[^\w-]/g, "") || `t${Date.now().toString(36)}${i}`, emoji: s(t?.emoji, 4) || "🔖", name: s(t?.name, 24), kind: t?.kind === "in" ? "in" : "out",
      category: s(t?.category, 40), subcategory: s(t?.subcategory, 40), amount: amount > 0 && amount <= 10_000_000_000 ? amount : null, ...(t?.who ? { who: true } : {}) };
  }).filter((t) => t.name && (t.kind === "in" || t.category));
  const seen = new Set();
  const uniq = items.filter((t) => (seen.has(t.id) ? false : seen.add(t.id)));
  const co = Math.round(Number(v?.confirmOver));
  return { items: uniq, confirmOver: co >= 0 && co <= 10_000_000_000 ? co : 2_000_000 };
}
const short = (n) => (n >= 1e6 && n % 1e5 === 0 ? `${n / 1e6} mln` : n >= 1000 && n % 1000 === 0 ? `${n / 1000} ming` : fmtN(n));
function fmtN(n) { return Math.round(n || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, " "); }
const rid = () => crypto.randomBytes(6).toString("hex") + Date.now().toString(36).slice(-4);
const esc = (s) => String(s == null ? "" : s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
const fmt = (n) => Math.round(n || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ");
const sgn = (n) => (n > 0 ? "+" : n < 0 ? "−" : "") + fmt(Math.abs(n));

// Rasxod turkumi — so'zdan (AI emas, oddiy qoidalar)
const CAT_RULES = [
  [/taksi|taxi|yandex/i, "Logistika", "Taxi"],
  [/dostavka|yetkaz|kuryer|pochta/i, "Logistika", "Dostavka"],
  [/benzin|yoqilg|propan|metan|transport|yo['‘’`]?l\s*kira/i, "Logistika", "Transport"],
  [/kraska|bo['‘’`]?yoq|lak\b|primer/i, "Kraska", "Boshqa"],
  [/material|plyonka|plenka|shisha|mdf|plastik|alyumin|oracal|orakal|list\b/i, "Material", "Boshqa material"],
  [/ijara|arenda/i, "Ijara", "Sex"],
  [/svet|elektr/i, "Kommunal", "Elektr"], [/\bsuv\b/i, "Kommunal", "Suv"], [/\bgaz\b/i, "Kommunal", "Gaz"], [/internet/i, "Kommunal", "Internet"],
  [/oylik/i, "Xodimlar", "Oylik"], [/avans/i, "Xodimlar", "Avans"], [/bonus/i, "Xodimlar", "Bonus"],
  [/reklama|instagram|smm|target/i, "Marketing", "Reklama"],
  [/ta['‘’`]?mir|remont|stanok/i, "Ta'mirlash", "Boshqa texnika"],
  [/soliq/i, "Soliq", "Soliq"],
];
// Kalit so'zlar (uvix:catKeywords = { "Kategoriya|Bo'lim": ["obed", "tushlik"] }) — rahbar qo'shgan, tayyor qoidalardan oldin tekshiriladi.
const kwNorm = (s) => String(s || "").toLowerCase().replace(/[‘’ʻʼ`´]/g, "'").trim();
const noteWords = (note) => kwNorm(note).split(/[^\p{L}\p{N}']+/u).filter((w) => w.length >= 3 && !/^\d+$/.test(w));
function cleanKeywords(v, cats) {
  const out = {};
  for (const [k, list] of Object.entries(v && typeof v === "object" ? v : {})) {
    const [c] = String(k).split("|");
    if (!c || (cats && typeof cats === "object" && !Array.isArray(cats) && !Object.prototype.hasOwnProperty.call(cats, c))) continue;
    const ws = [...new Set((Array.isArray(list) ? list : String(list || "").split(/[,;\n]/)).map(kwNorm).filter((w) => w.length >= 2 && w.length <= 30))].slice(0, 20);
    if (ws.length) out[String(k).slice(0, 90)] = ws;
  }
  return out;
}
function guessCategory(note, cats, kw) {
  const has = (c) => !cats || typeof cats !== "object" || Array.isArray(cats) || Object.prototype.hasOwnProperty.call(cats, c);
  const words = noteWords(note);
  if (kw && words.length) {
    for (const [k, list] of Object.entries(kw)) {
      const [c, sub] = k.split("|");
      if (!has(c)) continue;
      if ((list || []).some((x) => words.some((w) => w === x || (x.length >= 4 && w.startsWith(x))))) return { category: c, subcategory: sub || c };
    }
  }
  for (const [re, c, s] of CAT_RULES) if (re.test(note || "") && has(c)) return { category: c, subcategory: s };
  return { category: "Boshqa", subcategory: "Boshqa" };
}
// Yozilgan son → so'm: «1 200 000», «1.500.000», «600,000» (nuqta/vergul — minglik ajratkich), «1.5 mln», «1,5 mln», «45 ming», «500k».
// Birliksiz kasr («1.5») — tushunarsiz: 0 (2 so'm deb yozib qo'yilmasin)
function readSum(num, unit) {
  const t = String(num || "").replace(/\s/g, "").replace(/[.,]+$/, "");
  const mult = /^(mln|million)/i.test(unit || "") ? 1e6 : /^(k|ming)/i.test(unit || "") ? 1000 : 1;
  let n;
  if (/^\d+$/.test(t)) n = Number(t);
  else if (mult !== 1e6 && /^\d+([.,]\d{3})+$/.test(t)) n = Number(t.replace(/[.,]/g, ""));
  else if (mult === 1e6 && /^\d+([.,]\d{3}){2,}$/.test(t)) n = Number(t.replace(/[.,]/g, ""));
  else if (/^\d+([.,]\d{3})+[.,]\d{1,2}$/.test(t)) n = Number(t.replace(/[.,]\d{1,2}$/, "").replace(/[.,]/g, "")); // «1.500.000,00» — tiyin tashlanadi
  else if (/^\d+[.,]\d+$/.test(t) && (mult > 1 || Number(t.replace(",", ".")) >= 100)) n = Number(t.replace(",", "."));
  else return 0;
  n = Math.round(n * mult);
  return n > 0 && n <= 10_000_000_000 ? n : 0;
}
// «+1 200 000 izoh», «-45 000 taksi», «+500k Aziz», «+1.5 mln», «+600.000 so'm»
const ENTRY_RE = /^\s*([+\-−–])\s*(\d[\d\s]*(?:[.,]\d[\d\s]*)*[.,]?)\s*(k|ming|mln|million)?(?![\p{L}\d])\s*(.*)$/isu;
function parseEntry(text) {
  const m = ENTRY_RE.exec(String(text || ""));
  if (!m) return null;
  // «-12 000 2 ta non» — izoh boshidagi son summaga yopishmasin
  const tail = !m[3] && m[4].trim() && /^(\d{1,3}(?:\s\d{3})+)\s(\d{1,2})\s*$/.exec(m[2]);
  if (tail) { m[2] = tail[1]; m[4] = `${tail[2]} ${m[4]}`; }
  const amount = readSum(m[2], m[3]);
  if (!amount) return null;
  return { in: m[1] === "+", amount, note: m[4].replace(/^(so['ʻ‘’`]?m|сум|uzs)(?![\p{L}])\.?\s*/iu, "").trim().slice(0, 200) };
}
// Faqat summa so'ralgan joyda: «600 000», «600.000 so'm», «1,5 mln», «45 ming»
const parseAmount = (text) => {
  const m = /^\D*?(\d[\d\s]*(?:[.,]\d[\d\s]*)*)\s*(k|ming|mln|million)?(?![\p{L}])/iu.exec(String(text || ""));
  if (m) { const n = readSum(m[1], m[2]); if (n) return n; if (/[.,]/.test(m[1])) return 0; }
  const d = String(text || "").replace(/[^\d]/g, ""); const n = Number(d); return d && n > 0 && n <= 10_000_000_000 ? n : 0;
};
function localNow(d = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(d).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, hm: `${p.hour}:${p.minute}` };
}

module.exports = function registerCashBot(app, { atomic = require("./atomic").plain, getStmt, upsertStmt, readEmployees, requireAuth, bot, quotes, chatLink = null, webAppUrl = null, now = () => new Date(), onExpensesWritten = () => {}, startScheduler = true, expenseBind = null, chats = null, ripAreas = null, avatars = null, transcribe = null, chatOfEmp = null, cardChat = null }) {
  const readJson = (k, fb) => { try { const r = getStmt.get(k); return r ? JSON.parse(r.value) : fb; } catch { return fb; } };
  const write = (k, v) => { const s = JSON.stringify(v); upsertStmt.run(k, s); return s; };
  const list = (k) => { const v = readJson(k, []); return Array.isArray(v) ? v : []; };
  const today = () => localNow(now()).date;
  const audit = (who, what) => { const a = list("uvix:audit"); a.unshift({ id: rid(), who, what, when: now().toISOString() }); write("uvix:audit", a.slice(0, 500)); };

  const activeEmps = () => (readEmployees() || []).filter((e) => e && !e.deletedAt && e.active !== false);
  const canCash = (e) => !!e && (e.role === "admin" || e.role === "manager");
  const linesOf = (e) => (e?.role === "admin" || !LINES.includes(e?.line) ? LINES : [e.line]);
  const day = (line, date = today()) => cashDay(list("uvix:orders"), list("uvix:transactions"), list("uvix:transfers"), line, date);

  // Oyni yopish (month-close.js): yopilgan oyga faqat rahbar yozadi
  const locked = (user, date) => lockedFor(list("uvix:transfers"), user, date);
  const mustOpen = (user, date) => { if (date && locked(user, date)) throw Object.assign(new Error(lockText(date)), { status: 403, error: "month_closed" }); };
  // Oxirgi yopilgan oyning shu kassadagi naqdi: { month, sum, text }
  const closedNote = (line, month = null) => {
    const tr = list("uvix:transfers"), c = activeCloses(tr, line).filter((x) => !month || x.month === month).pop();
    if (!c) return null;
    const k = computeKassa(list("uvix:orders"), list("uvix:transactions"), tr, { to: endOf(c.month) })[line].naqd.bal, mv = Number(c.carry?.naqd) || 0;
    return { month: c.month, name: monthName(c.month), sum: k, mode: c.mode, moved: mv, text: c.mode === "hand" ? "rahbariyatga topshirildi" : c.mode === "move" && mv ? `${fmt(mv)} keyingi oyga o'tkazildi` : "pul shu oyda qoldi, sanashga qo'shilmaydi" };
  };
  registerMonthClose(app, { atomic, getStmt, upsertStmt, requireAuth, requireAdmin: (req, res, next) => (req.user?.role === "admin" ? next() : res.status(403).json({ error: "forbidden", message: "Oyni faqat rahbar yopadi" })), today, now, audit });

  // ---- yozuvlar ----
  // 174: confirm — sanashda «kassada bor» deb belgilangan, fakti yo'q naqd to'lovlar ("all" — hammasi; bot shunday qiladi).
  // Ular fakt bo'ladi (kassaga kiradi), shuning uchun kutilgan summaga qo'shiladi; qolganlari «kutilmoqda»da qoladi.
  const pendSum = (ps) => ps.reduce((a, p) => a + p.amount, 0);
  function recordCount({ line, counted, note = "", user, via, confirm = [] }) {
    if (!LINES.includes(line)) throw Object.assign(new Error("Kassa noto'g'ri"), { status: 400 });
    counted = Math.round(Number(counted));
    if (!(counted >= 0) || counted > 10_000_000_000) throw Object.assign(new Error("Summani kiriting"), { status: 400 });
    const date = today();
    const d = day(line, date);
    const chosen = confirm === "all" ? d.pending : d.pending.filter((p) => (confirm || []).includes(p.paymentId));
    const expected = d.expected + pendSum(chosen);
    const rec = { id: rid(), kind: "count", date, line, type: "naqd", expected, counted, diff: counted - expected, note: String(note || "").trim().slice(0, 200), via, createdBy: user.name, createdAt: now().toISOString(), ...(chosen.length ? { confirmed: chosen.map((p) => p.paymentId) } : {}) };
    atomic.run(() => {
      if (chosen.length) {
        const { orders } = confirmPays(list("uvix:orders"), rec.confirmed, { by: "cash", ref: rec.id, at: rec.createdAt, who: user.name });
        write("uvix:orders", orders);
      }
      write("uvix:transfers", [rec, ...list("uvix:transfers")]);
      audit(user.name, `Naqd sanash · ${NAME[line]}: ${fmt(counted)} so'm${rec.diff ? ` (farq ${sgn(rec.diff)} — hisobsiz farq)` : " — mos"}${via === "bot" ? " · bot" : ""}`);
    });
    if (rec.diff) {
      for (const a of activeEmps().filter((e) => e.role === "admin" && e.id !== user.id)) {
        Promise.resolve(bot?.sendToEmployee(a.id, `⚠️ <b>${NAME[line]} naqd</b>: sanashda farq <b>${sgn(rec.diff)}</b> so'm\nKutilgan ${fmt(rec.expected)} · sanaldi ${fmt(counted)} · ${esc(user.name)}`)).catch(() => {});
      }
    }
    try { checkRepeat(line); } catch (e) { console.error("Takroriy farq:", e.message); }
    return rec;
  }
  function setCountNote(id, note) {
    const all = list("uvix:transfers");
    const r = all.find((x) => x && x.id === id && x.kind === "count");
    if (!r) return null;
    r.note = String(note || "").trim().slice(0, 200);
    write("uvix:transfers", all);
    return r;
  }
  function recordIncome({ line, amount, note, user, date, via = "bot", who = null }) {
    mustOpen(user, date);
    const rec = { id: rid(), kind: "income", date: date || today(), to: { line, type: "naqd" }, amount, note: note || "Boshqa kirim", via, createdBy: user.name, createdAt: now().toISOString(), ...(who ? { who } : {}) };
    write("uvix:transfers", [rec, ...list("uvix:transfers")]);
    audit(user.name, `Kassa boti: boshqa kirim ${fmt(amount)} so'm naqd · ${NAME[line]}${note ? ` — ${note}` : ""}`);
    return rec;
  }
  function recordExpense({ line, amount, note, category, subcategory, user, date, via = "bot", recurringId = null, employeeId = null }) {
    mustOpen(user, date);
    // Oylik/avans: yo'nalish xodimniki (ilovadagi formadek), pul esa yozilgan kassadan chiqadi
    const staff = employeeId ? activeEmps().find((e) => e.id === employeeId) : null, own = staff && staff.role !== "admin" && ["UVIXPRINT", "UVONYX", "common"].includes(staff.line) ? staff.line : null;
    const raw = getStmt.get("uvix:transactions")?.value || "[]";
    const txs = list("uvix:transactions");
    const tx = { id: rid(), type: "chiqim", date: date || today(), amount, paymentType: "naqd", note: note || "", category, subcategory, line: own || line, ...(own && own !== line ? { paidFrom: line } : {}), ...(staff ? { employeeId } : {}), createdBy: user.name, createdAt: now().toISOString(), source: via, ...(recurringId ? { recurringId } : {}) };
    const next = write("uvix:transactions", [tx, ...txs]);
    audit(user.name, `Kassa boti: rasxod ${fmt(amount)} so'm naqd · ${NAME[line]} — ${category}${note ? ` (${note})` : ""}`);
    try { onExpensesWritten(raw, next); } catch (e) { console.error("Rasxod xabarnomasi:", e.message); }
    return tx;
  }

  function dropTx(id, emp) {
    const raw = getStmt.get("uvix:transactions")?.value || "[]", txs = list("uvix:transactions"), t = txs.find((x) => x && x.id === id && !x.deletedAt); if (!t) return;
    mustOpen(emp, t.date);
    t.deletedAt = now().toISOString(); t.deletedBy = emp.name;
    const next = write("uvix:transactions", txs);
    try { onExpensesWritten(raw, next); } catch (e) { console.error("Rasxod xabarnomasi:", e.message); }
  }

  // ---- HTTP: ilovadagi «Sanash» ----
  const lineAllowed = (req, line) => req.user.role === "admin" || ((!req.can || req.can("kassa.view")) && (!req.scopeFor?.("uvix:transfers") || req.scopeFor("uvix:transfers") === line));
  app.get("/api/kassa/cash-day", requireAuth, (req, res) => {
    const line = String(req.query.line || "");
    if (!LINES.includes(line)) return res.status(400).json({ error: "bad_line" });
    if (!lineAllowed(req, line)) return res.status(403).json({ error: "forbidden", message: "Bu kassani ko'rish huquqi yo'q" });
    res.json({ date: today(), line, ...day(line) });
  });
  app.post("/api/kassa/count", requireAuth, (req, res) => {
    const line = String(req.body?.line || "");
    if (!LINES.includes(line)) return res.status(400).json({ error: "bad_line", message: "Kassa noto'g'ri" });
    if (req.user.ro) return res.status(403).json({ error: "readonly", message: "Ko'rish rejimida saqlab bo'lmaydi" });
    if (!lineAllowed(req, line)) return res.status(403).json({ error: "forbidden", message: "Bu kassani sanash huquqi yo'q" });
    try {
      const rec = recordCount({ line, counted: req.body?.counted, note: req.body?.note, user: req.user, via: "app", confirm: Array.isArray(req.body?.confirm) ? req.body.confirm.map(String) : [] });
      res.json({ record: rec, transfers: list("uvix:transfers"), ...(rec.confirmed ? { orders: list("uvix:orders") } : {}) });
    } catch (e) { res.status(e.status || 500).json({ error: "bad_request", message: e.message }); }
  });

  // ---- 188: Telegram mini-ilova — naqd kalendar API ----
  // Faqat rahbar (ikkala kassa) va menejer (o'z yo'nalishi); ko'rish rejimida (ro) — faqat o'qish.
  const empOfReq = (req) => activeEmps().find((e) => e.id === req.user.id) || null;
  const calLines = (req) => { const e = empOfReq(req); return canCash(e) ? linesOf(e) : []; };
  const calGuard = (req, res, line) => {
    const ls = calLines(req);
    if (!ls.length) { res.status(403).json({ error: "forbidden", message: "Naqd kalendar faqat rahbar va menejer uchun" }); return null; }
    const l = line && ls.includes(line) ? line : line ? null : ls[0];
    if (!l) { res.status(403).json({ error: "forbidden", message: "Bu kassani ko'rish huquqi yo'q" }); return null; }
    return l;
  };
  // ---- 190: aqlli belgilar (⚡ 🔁 📌 💰) ----
  const insState = () => { const v = readJson(KEY_INS, {}); return v && typeof v === "object" && !Array.isArray(v) ? v : {}; };
  const recCfg = () => { const v = readJson(KEY_REC, {}); return { items: Array.isArray(v?.items) ? v.items.filter(Boolean) : [], declined: v?.declined && typeof v.declined === "object" ? v.declined : {} }; };
  const promList = () => list(KEY_PROM).filter(Boolean);
  const lineOfTx = (byId) => (x) => (LINES.includes(x.paidFrom) ? x.paidFrom : LINES.includes(x.line) ? x.line : x.relatedOrderId && byId.has(x.relatedOrderId) ? byId.get(x.relatedOrderId) : "UVIXPRINT");
  const orderLines = (orders) => new Map(orders.filter(Boolean).map((o) => [o.id, lineOfOrder(o)]));
  function countsOf(transfers, line) {
    const m = new Map();
    for (const r of transfers) if (r && !r.deletedAt && r.kind === "count" && r.line === line && (r.type || "naqd") === "naqd" && (!m.has(r.date) || String(r.createdAt) > String(m.get(r.date).createdAt))) m.set(r.date, r);
    return [...m.values()].map((r) => ({ date: r.date, diff: r.diff || 0 }));
  }
  // Bir oy uchun: ⚡ kunlar, 🔁 kunlar va ogohlantirish, 📌 va 💰 sanalari, oy oxirigacha kutilayotgan
  function monthInsights(data, line, ym, t, start) {
    const memo = new Map();
    const outOf = (date) => { if (!memo.has(date)) memo.set(date, cashDay(data.orders, data.txs, data.transfers, line, date).out); return memo.get(date); };
    const dis = insState().dismissed || {};
    const ax = new Map();
    for (let dd = 1; dd <= daysIn(ym); dd++) {
      const date = `${ym}-${String(dd).padStart(2, "0")}`;
      if (date > t || (start && date < start) || dis[`${line}|${date}`]) continue;
      const a = ins.anomalyOf(date, outOf, start);
      if (a) ax.set(date, a);
    }
    const rep = ins.diffAlerts(countsOf(data.transfers, line), t);
    const lOf = lineOfTx(orderLines(data.orders));
    const pins = new Map(), proms = new Map();
    let expIn = 0, expOut = 0, nIn = 0, nOut = 0;
    for (const it of recCfg().items) {
      if (it.deletedAt || it.line !== line) continue;
      const st = ins.recurringStatus(it, data.txs, ym, t, lOf);
      if (st.paid) continue;
      if (!pins.has(st.due)) pins.set(st.due, []);
      pins.get(st.due).push({ id: it.id, name: it.name, amount: it.amount, stale: st.stale, late: st.due < t });
      if (st.due >= t) { expOut += it.amount; nOut++; }
    }
    const byOrder = new Map(data.orders.filter(Boolean).map((o) => [o.id, o]));
    for (const p of promList()) {
      if (p.line !== line || ymOf(p.date) !== ym) continue;
      const stt = ins.promiseStatus(p, byOrder.get(p.orderId), t);
      if (stt === "done" || stt === "dropped") continue;
      if (!proms.has(p.date)) proms.set(p.date, []);
      proms.get(p.date).push({ id: p.id, orderId: p.orderId, customer: p.customer, orderNumber: p.orderNumber, amount: p.amount, late: stt === "late" });
      if (stt === "open") { expIn += p.amount; nIn++; }
    }
    return { ax, rep, pins, proms, expected: { in: expIn, out: expOut, nIn, nOut } };
  }
  const shortD = (date) => { const x = new Date(`${date}T12:00:00Z`); return `${x.getUTCDate()}-${OY[x.getUTCMonth()].slice(0, 3).toLowerCase()}`; };
  const alertText = (line, a) => `🔁 <b>${NAME[line]} naqd: ${a.kind === "streak" ? `${a.dates.length} kun ketma-ket farq` : `7 kunda ${a.dates.length} marta kamomad`}</b>\n${a.dates.map((d) => `${shortD(d)} ${sgn(countsOf(list("uvix:transfers"), line).find((c) => c.date === d)?.diff || 0)}`).join(" · ")}\nJami <b>${sgn(a.total)}</b>`;
  // 🔁 — yangi ogohlantirish bo'lsa rahbarga bir marta xabar
  function checkRepeat(line) {
    const r = ins.diffAlerts(countsOf(list("uvix:transfers"), line), today());
    if (!r.alert) return null;
    const stt = insState();
    const sent = stt.sent || {};
    if (sent[`${line}|${r.alert.key}`]) return r.alert;
    sent[`${line}|${r.alert.key}`] = now().toISOString();
    write(KEY_INS, { ...stt, sent: Object.fromEntries(Object.entries(sent).slice(-200)) });
    const url = appUrl("kalendar");
    for (const a of activeEmps().filter((e) => e.role === "admin")) {
      if (!bot?.isLinked?.(a.id)) continue;
      Promise.resolve(bot.sendToEmployee(a.id, `${alertText(line, r.alert)}\nSanash yoki yozilmagan rasxodni tekshiring.`, url ? { reply_markup: { inline_keyboard: [[{ text: "📅 Kalendar", web_app: { url } }]] } } : undefined)).catch(() => {});
    }
    return r.alert;
  }
  // 💰 va'da yozish (mini-ilova va bot)
  function makePromise(emp, orderId, date, amount, via) {
    const o = list("uvix:orders").find((x) => x && x.id === orderId && !x.deletedAt);
    if (!o) throw Object.assign(new Error("Buyurtma topilmadi"), { status: 404 });
    const line = lineOfOrder(o);
    if (!linesOf(emp).includes(line)) throw Object.assign(new Error("Bu yo'nalish buyurtmasi emas"), { status: 403 });
    const due = Math.max(0, (o.agreementUzs || 0) - (o.payments || []).filter((p) => p && !p.deletedAt).reduce((a, p) => a + (p.amount || 0), 0));
    if (!(due > 0)) throw Object.assign(new Error("Bu buyurtmada qarz yo'q"), { status: 400 });
    const t = today();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date)) || date < t || date > ins.addDays(t, 90)) throw Object.assign(new Error("Sana bugundan 90 kungacha bo'lsin"), { status: 400 });
    amount = Math.round(Number(amount) || due);
    if (!(amount > 0) || amount > due) throw Object.assign(new Error(`Summa qarzdan (${fmt(due)}) ko'p bo'lmasin`), { status: 400 });
    const all = promList();
    for (const p of all) if (p.orderId === o.id && !p.dropped && ins.promiseStatus(p, o, t) !== "done") { p.dropped = true; p.replacedAt = now().toISOString(); }
    const rec = { id: rid(), orderId: o.id, orderNumber: o.orderNumber, customer: o.customer, line, amount, date, baseIds: (o.payments || []).filter((p) => p && !p.deletedAt).map((p) => p.id), createdBy: emp.name, createdAt: now().toISOString(), via };
    write(KEY_PROM, [rec, ...all].slice(0, 1000));
    audit(emp.name, `Va'da: ${o.customer} (${o.orderNumber}) — ${fmt(amount)} so'm, ${date}${via === "bot" ? " · bot" : " · mini-ilova"}`);
    return rec;
  }
  function payRecurring(emp, id, date, via) {
    const it = recCfg().items.find((x) => x.id === id && !x.deletedAt);
    if (!it) throw Object.assign(new Error("Doimiy xarajat topilmadi"), { status: 404 });
    if (!linesOf(emp).includes(it.line)) throw Object.assign(new Error("Bu kassa sizniki emas"), { status: 403 });
    const tx = recordExpense({ line: it.line, amount: it.amount, note: it.note || it.name, category: it.category, subcategory: it.subcategory, user: emp, date, via, recurringId: it.id });
    if (date && date !== today()) reconcile(it.line, date);
    return { it, tx };
  }
  const canWrite = (req, res) => {
    if (req.user.ro) { res.status(403).json({ error: "readonly", message: "Ko'rish rejimida saqlab bo'lmaydi" }); return null; }
    const emp = empOfReq(req);
    if (!canCash(emp)) { res.status(403).json({ error: "forbidden", message: "Faqat rahbar va menejer" }); return null; }
    return emp;
  };
  app.post("/api/kassa/insight/dismiss", requireAuth, (req, res) => {
    if (!canWrite(req, res)) return;
    const line = calGuard(req, res, String(req.body?.line || ""));
    if (!line) return;
    const date = String(req.body?.date || "");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return res.status(400).json({ error: "bad_date" });
    const stt = insState();
    write(KEY_INS, { ...stt, dismissed: { ...(stt.dismissed || {}), [`${line}|${date}`]: 1 } });
    res.json({ ok: true });
  });
  app.get("/api/kassa/recurring", requireAuth, (req, res) => {
    const ls = calLines(req);
    if (!ls.length) return res.status(403).json({ error: "forbidden" });
    const data = { orders: list("uvix:orders"), txs: list("uvix:transactions") };
    const lOf = lineOfTx(orderLines(data.orders));
    const t = today();
    res.json({ items: recCfg().items.filter((x) => !x.deletedAt && ls.includes(x.line)).map((x) => ({ ...x, status: ins.recurringStatus(x, data.txs, ymOf(t), t, lOf) })).sort((a, b) => a.day - b.day),
      suggestions: ls.flatMap((l) => ins.findRecurring(data.txs, l, t, recCfg(), lOf)).slice(0, 5) });
  });
  app.post("/api/kassa/recurring/add", requireAuth, (req, res) => {
    const emp = canWrite(req, res); if (!emp) return;
    const line = calGuard(req, res, String(req.body?.line || "")); if (!line) return;
    const key = String(req.body?.key || "");
    const data = { orders: list("uvix:orders"), txs: list("uvix:transactions") };
    const cfg = recCfg();
    const s = ins.findRecurring(data.txs, line, today(), cfg, lineOfTx(orderLines(data.orders))).find((x) => x.key === key);
    if (!s) return res.status(404).json({ error: "not_found", message: "Taklif topilmadi" });
    const item = { id: rid(), key: s.key, line, name: s.name, category: s.category, subcategory: s.subcategory, note: s.note, day: s.day, amount: s.amount, createdAt: now().toISOString(), createdBy: emp.name };
    write(KEY_REC, { ...cfg, items: [...cfg.items, item] });
    audit(emp.name, `Doimiy xarajat qo'shildi: ${item.name} — har oy ${item.day}-sana, ${fmt(item.amount)} so'm · ${NAME[line]} naqd`);
    res.json({ ok: true, item });
  });
  app.post("/api/kassa/recurring/decline", requireAuth, (req, res) => {
    if (!canWrite(req, res)) return;
    const line = calGuard(req, res, String(req.body?.line || "")); if (!line) return;
    const cfg = recCfg();
    write(KEY_REC, { ...cfg, declined: { ...cfg.declined, [`${line}|${String(req.body?.key || "").slice(0, 200)}`]: 1 } });
    res.json({ ok: true });
  });
  app.post("/api/kassa/recurring/delete", requireAuth, (req, res) => {
    const emp = canWrite(req, res); if (!emp) return;
    const cfg = recCfg();
    const it = cfg.items.find((x) => x.id === String(req.body?.id || "") && !x.deletedAt && linesOf(emp).includes(x.line));
    if (!it) return res.status(404).json({ error: "not_found" });
    it.deletedAt = now().toISOString(); it.deletedBy = emp.name;
    write(KEY_REC, cfg);
    audit(emp.name, `Doimiy xarajat o'chirildi: ${it.name}`);
    res.json({ ok: true });
  });
  app.post("/api/kassa/recurring/pay", requireAuth, (req, res) => {
    const emp = canWrite(req, res); if (!emp) return;
    const date = req.body?.date ? String(req.body.date) : today();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !canBack(date)) return res.status(400).json({ error: "bad_date", message: `Faqat so'nggi ${BACK_DAYS} kunga yozish mumkin` });
    try {
      const { it, tx } = payRecurring(emp, String(req.body?.id || ""), date === today() ? null : date, "tgapp");
      const r = { kind: "exp", id: tx.id, line: it.line, date, amount: it.amount, label: it.name };
      appUndo.set(r.id, { ...r, userId: emp.id, at: Date.now() });
      res.json({ ok: true, record: r });
    } catch (e) { res.status(e.status || 400).json({ error: "bad_request", message: e.message }); }
  });
  app.post("/api/kassa/promise", requireAuth, (req, res) => {
    const emp = canWrite(req, res); if (!emp) return;
    try { res.json({ ok: true, promise: makePromise(emp, String(req.body?.orderId || ""), String(req.body?.date || ""), req.body?.amount, "tgapp") }); }
    catch (e) { res.status(e.status || 400).json({ error: "bad_request", message: e.message }); }
  });
  app.post("/api/kassa/promise/drop", requireAuth, (req, res) => {
    const emp = canWrite(req, res); if (!emp) return;
    const all = promList();
    const p = all.find((x) => x.id === String(req.body?.id || "") && linesOf(emp).includes(x.line));
    if (!p) return res.status(404).json({ error: "not_found" });
    p.dropped = true; p.droppedBy = emp.name; p.droppedAt = now().toISOString();
    write(KEY_PROM, all);
    audit(emp.name, `Va'da bekor qilindi: ${p.customer} (${p.orderNumber}) ${fmt(p.amount)} so'm`);
    res.json({ ok: true });
  });
  // ---- 191: naqd «Boshqa kirim»ni buyurtmaga bog'lash (Pul → Kirimlar → «Bog'lash») ----
  // Kirim o'chiriladi (deletedAt + linked), o'rniga shu sanada buyurtmaning naqd to'lovi (fakt) — kassa summasi o'zgarmaydi.
  // Buyurtmada shu summada tasdiqlanmagan naqd to'lov bo'lsa — yangisi yozilmaydi, o'sha tasdiqlanadi.
  const adminOnly = (req, res) => {
    if (req.user.role !== "admin") { res.status(403).json({ error: "forbidden", message: "Faqat rahbar" }); return null; }
    return activeEmps().find((e) => e.id === req.user.id) || { id: req.user.id, name: req.user.name, role: "admin" };
  };
  app.post("/api/kassa/income/link", requireAuth, atomic.route((req, res) => {
    const emp = adminOnly(req, res); if (!emp) return;
    const all = list("uvix:transfers");
    const r = all.find((x) => x && x.id === String(req.body?.incomeId || "") && x.kind === "income" && !x.deletedAt);
    if (!r) return res.status(404).json({ error: "not_found", message: "Kirim topilmadi yoki allaqachon bog'langan" });
    if (payType(r.to?.type) !== "naqd") return res.status(400).json({ error: "not_cash", message: "Faqat naqd kirim" });
    const orders = list("uvix:orders");
    const o = orders.find((x) => x && x.id === String(req.body?.orderId || "") && !x.deletedAt);
    if (!o) return res.status(404).json({ error: "not_found", message: "Buyurtma topilmadi" });
    const line = r.to?.line || "UVIXPRINT";
    if (lineOfOrder(o) !== line) return res.status(400).json({ error: "other_line", message: `${o.orderNumber} — ${NAME[lineOfOrder(o)]} buyurtmasi, kirim esa ${NAME[line]} kassasida` });
    const amount = Math.round(Number(r.amount) || 0);
    const at = now().toISOString();
    const pend = (o.payments || []).find((p) => p && !p.deletedAt && !p.fact && payType(p.paymentType) === "naqd" && Math.round(Number(p.amount)) === amount);
    let paymentId, confirmed = false;
    try {
      if (pend) {
        const prev = { date: pend.date };
        pend.fact = { by: "cash", ref: r.id, at, who: emp.name };
        pend.date = r.date;
        write("uvix:orders", orders);
        paymentId = pend.id; confirmed = prev;
      } else {
        const x = quotes.payOrderCash(o.id, amount, emp, `Naqd · ${String(r.note || "Boshqa kirim").slice(0, 60)}`, r.date, "link");
        paymentId = x.payment.id;
      }
    } catch (e) { return res.status(e.status || 400).json({ error: "bad_request", message: e.message }); }
    const all2 = list("uvix:transfers");
    const r2 = all2.find((x) => x && x.id === r.id);
    r2.deletedAt = at; r2.deletedBy = emp.name; r2.linked = { orderId: o.id, orderNumber: o.orderNumber, customer: o.customer, paymentId, ...(confirmed ? { confirmed: true, prevDate: confirmed.date } : {}), at };
    write("uvix:transfers", all2);
    audit(emp.name, `Naqd kirim bog'landi: +${fmt(amount)} so'm (${r.date}, ${NAME[line]}) → ${o.orderNumber} · ${o.customer}${confirmed ? " — CRM'dagi to'lov tasdiqlandi" : ""}`);
    res.json({ ok: true, paymentId, confirmed: !!confirmed, order: list("uvix:orders").find((x) => x && x.id === o.id), transfers: all2 });
  }));
  // 193: bitta naqd kirimni bir nechta buyurtmaga taqsimlash (bor buyurtmalar + eslab ochilgan yangilari).
  // parts: [{ orderId, amount } | { new: { customer, title, price, date }, amount }]. Qolgani — yangi «Boshqa kirim» bo'lib qoladi.
  const splitIncome = (req, res) => { const emp = adminOnly(req, res); if (emp) splitCore(emp, req.body, res); };
  function splitCore(emp, body, res, { comment = "" } = {}) {
    const req = { body };
    const id = String(req.body?.incomeId || "");
    // Bog'langan kirim qayta taqsimlansa — avval eskisi yechiladi, hammasi bitta yozishda (xato bo'lsa hech narsa o'zgarmaydi)
    let before = null;
    if (list("uvix:transfers").some((x) => x && x.id === id && x.kind === "income" && x.linked)) {
      if (req.body?.relink !== true) return res.status(409).json({ error: "linked", message: "Bu kirim allaqachon bog'langan. Sahifani yangilang" });
      try { before = unlinkIncome(id, emp, new Set((Array.isArray(req.body?.parts) ? req.body.parts : []).map((p) => String(p?.orderId || "")))); } catch (e) { if (!e.status) throw e; return res.status(e.status).json({ error: e.code || "bad_request", message: e.message }); }
    }
    const all = list("uvix:transfers");
    const r = all.find((x) => x && x.id === id && x.kind === "income" && !x.deletedAt);
    if (!r) return res.status(404).json({ error: "not_found", message: "Kirim topilmadi yoki allaqachon bog'langan" });
    if (payType(r.to?.type) !== "naqd") return res.status(400).json({ error: "not_cash", message: "Faqat naqd kirim" });
    const line = r.to?.line || "UVIXPRINT";
    const total = Math.round(Number(r.amount) || 0);
    const raw = Array.isArray(req.body?.parts) ? req.body.parts.slice(0, 40) : [];
    const orders = list("uvix:orders");
    const dueOf = (o) => Math.max(0, (o.agreementUzs || 0) - (o.payments || []).filter((p) => p && !p.deletedAt).reduce((a, p) => a + (p.amount || 0), 0));
    const parts = [];
    const used = new Map();
    for (const [i, p] of raw.entries()) {
      const amount = Math.round(Number(p?.amount) || 0);
      if (!(amount > 0)) return res.status(400).json({ error: "bad_amount", message: `${i + 1}-qator: summani kiriting` });
      if (p?.new) {
        const n = p.new;
        const customer = String(n.customer || "").trim().slice(0, 120), title = String(n.title || "").trim().slice(0, 160), price = Math.round(Number(n.price) || 0);
        const date = /^\d{4}-\d{2}-\d{2}$/.test(String(n.date || "")) && String(n.date) <= today() ? String(n.date) : today();
        if (!customer) return res.status(400).json({ error: "bad_new", message: `${i + 1}-qator: mijoz nomini yozing` });
        if (!(price > 0) || amount > price) return res.status(400).json({ error: "bad_new", message: `${i + 1}-qator: narx to'lovdan (${fmt(amount)}) kam bo'lmasin` });
        const tg = { telegramChatId: String(n.telegramChatId || "").slice(0, 40), telegramUsername: String(n.telegramUsername || "").replace(/^@/, "").slice(0, 40), leadId: String(n.leadId || "").slice(0, 60), phone: String(n.phone || "").slice(0, 40) };
        parts.push({ kind: "new", customer, title, price, date, amount, tg, chatId: tg.telegramChatId || null });
      } else {
        const o = orders.find((x) => x && x.id === String(p?.orderId || "") && !x.deletedAt);
        if (!o) return res.status(404).json({ error: "not_found", message: `${i + 1}-qator: buyurtma topilmadi` });
        if (lineOfOrder(o) !== line) return res.status(400).json({ error: "other_line", message: `${o.orderNumber} — ${NAME[lineOfOrder(o)]} buyurtmasi, kirim esa ${NAME[line]} kassasida` });
        // CRM'da kutilayotgan xuddi shu summadagi naqd to'lov bo'lsa — yangisi yozilmaydi, o'sha tasdiqlanadi
        const pend = !used.has(o.id) && (o.payments || []).find((x) => x && !x.deletedAt && !x.fact && payType(x.paymentType) === "naqd" && Math.round(Number(x.amount)) === amount);
        if (pend) { used.set(o.id, 0); parts.push({ kind: "pend", orderId: o.id, paymentId: pend.id, amount, chatId: p.chatId ? String(p.chatId).slice(0, 40) : null }); continue; }
        const u = (used.get(o.id) || 0) + amount;
        if (u > dueOf(o)) return res.status(400).json({ error: "over_due", message: `${o.orderNumber}: summa qarzdan (${fmt(dueOf(o))}) ko'p` });
        used.set(o.id, u);
        parts.push({ kind: "order", orderId: o.id, amount, chatId: p.chatId ? String(p.chatId).slice(0, 40) : null });
      }
    }
    if (!parts.length) return res.status(400).json({ error: "empty", message: "Kamida bitta buyurtma qo'shing" });
    const sum = parts.reduce((a, p) => a + p.amount, 0);
    if (sum > total) return res.status(400).json({ error: "over_total", message: `Taqsimlangan (${fmt(sum)}) kirimdan (${fmt(total)}) ko'p` });
    const at = now().toISOString();
    const done = [];
    try {
      for (const p of parts) {
        if (p.kind === "pend") {
          const os = list("uvix:orders"), o = os.find((x) => x && x.id === p.orderId), pp = o.payments.find((x) => x && x.id === p.paymentId), prevDate = pp.date;
          pp.fact = { by: "cash", ref: r.id, at, who: emp.name }; pp.date = r.date; write("uvix:orders", os);
          done.push({ orderId: o.id, orderNumber: o.orderNumber, customer: o.customer, paymentId: pp.id, amount: p.amount, confirmed: true, prevDate, ...(p.chatId ? { chatId: p.chatId } : {}) });
          continue;
        }
        let orderId = p.orderId, created = !!before?.created.has(p.orderId);
        if (p.kind === "new") {
          orderId = quotes.openSplitOrder({ customer: p.customer, title: p.title, price: p.price, line, date: p.date, user: emp, comment: "Taqsimlash", ...p.tg }).id; created = true;
        }
        const y = quotes.payOrderCash(orderId, p.amount, emp, comment || `Naqd · taqsimlangan (${String(r.note || "Boshqa kirim").slice(0, 40)})`, r.date, "split");
        done.push({ orderId, orderNumber: y.order.orderNumber, customer: y.order.customer, paymentId: y.payment.id, amount: p.amount, ...(created ? { created: true } : {}), ...(p.chatId ? { chatId: p.chatId } : {}) });
      }
    } catch (e) {
      if (!e.status) throw e; // kutilmagan xato — hammasi orqaga qaytadi
      return res.status(e.status).json({ error: "bad_request", message: e.message });
    }
    if (done.some((d) => d.chatId)) { // 194: to'lov qaysi chat asosida yozilgani
      const os = list("uvix:orders");
      for (const d of done) if (d.chatId) { const pp = (os.find((o) => o && o.id === d.orderId)?.payments || []).find((x) => x && x.id === d.paymentId); if (pp) pp.chatId = d.chatId; }
      write("uvix:orders", os);
    }
    const all2 = list("uvix:transfers");
    const r2 = all2.find((x) => x && x.id === r.id);
    let rest = null;
    if (sum < total) {
      rest = { id: rid(), kind: "income", date: r.date, to: { ...r.to }, amount: total - sum, note: r.note || "Boshqa kirim", via: r.via || "split", createdBy: r.createdBy || emp.name, createdAt: r.createdAt || at, splitFrom: r.id };
      all2.unshift(rest);
    }
    r2.deletedAt = at; r2.deletedBy = emp.name; r2.linked = { split: done, restId: rest?.id || null, at };
    write("uvix:transfers", all2);
    audit(emp.name, `Naqd kirim taqsimlandi: ${fmt(sum)} / ${fmt(total)} so'm (${r.date}, ${NAME[line]}) → ${done.map((d) => d.orderNumber).join(", ")}${rest ? ` · qoldi ${fmt(rest.amount)}` : ""}`);
    const ids = new Set([...done.map((d) => d.orderId), ...(before?.ids || [])]);
    res.json({ ok: true, split: done, rest, orders: list("uvix:orders").filter((o) => o && ids.has(o.id)), transfers: all2 });
  }
  app.post("/api/kassa/income/split", requireAuth, atomic.route(splitIncome));
  // Bog'lanishni yechish (yadro): to'lovlar o'chadi yoki yana «kutilmoqda» bo'ladi, qoldiq yozuv ketadi, kirim qaytadi.
  // keep — shu saqlashda qayta ishlatiladigan buyurtmalar: hozirgina ochilgan bo'lsa ham chiqindiga ketmaydi
  function unlinkIncome(id, emp, keep = new Set()) {
    const all = list("uvix:transfers");
    const r = all.find((x) => x && x.id === id && x.kind === "income" && x.linked);
    if (!r) throw Object.assign(new Error("Bog'langan kirim topilmadi"), { status: 404, code: "not_found" });
    const l = r.linked, parts = l.split || [l];
    const rest = l.restId && all.find((x) => x && x.id === l.restId);
    if (rest && rest.linked) throw Object.assign(new Error("Qolgan qism allaqachon bog'langan — avval uni bekor qiling"), { status: 400, code: "rest_linked" });
    for (const d of parts) {
      try {
        if (d.confirmed) {
          const orders = list("uvix:orders");
          const p = (orders.find((x) => x && x.id === d.orderId)?.payments || []).find((x) => x && x.id === d.paymentId);
          if (p && p.fact?.ref === r.id) { delete p.fact; if (d.prevDate) p.date = d.prevDate; write("uvix:orders", orders); }
        } else quotes.undoCashPayment(d.orderId, d.paymentId, emp);
      } catch (e) { if (e.status !== 404) throw e; }
      if (d.created && !keep.has(d.orderId)) quotes.dropFreshOrder(d.orderId, emp);
    }
    if (rest && !rest.deletedAt) { rest.deletedAt = now().toISOString(); rest.deletedBy = emp.name; }
    delete r.deletedAt; delete r.deletedBy; delete r.linked;
    write("uvix:transfers", all);
    audit(emp.name, `Naqd kirim bog'lanishi bekor qilindi: +${fmt(r.amount)} so'm ← ${parts.map((d) => d.orderNumber).join(", ")}`);
    return { transfers: all, ids: new Set(parts.map((d) => d.orderId)), created: new Set(parts.filter((d) => d.created).map((d) => d.orderId)) };
  }
  app.post("/api/kassa/income/unlink", requireAuth, atomic.route((req, res) => {
    const emp = adminOnly(req, res); if (!emp) return;
    let u; try { u = unlinkIncome(String(req.body?.incomeId || ""), emp); } catch (e) { if (!e.status) throw e; return res.status(e.status).json({ error: e.code || "bad_request", message: e.message }); }
    const orders = list("uvix:orders").filter((o) => o && u.ids.has(o.id));
    res.json({ ok: true, order: orders[0] || null, orders, transfers: u.transfers });
  }));
  // ---- 198: «Boshqa kirim»ni tuzatish — faqat rahbar, sabab majburiy, o'chirish = belgi (tiklasa bo'ladi) ----
  const incReason = (req, res) => {
    const reason = String(req.body?.reason || "").trim().slice(0, 200);
    if (reason.length < 2) { res.status(400).json({ error: "no_reason", message: "Sababini yozing" }); return null; }
    return reason;
  };
  const incFind = (all, id, res) => {
    const r = all.find((x) => x && x.id === String(id || "") && x.kind === "income");
    if (!r) { res.status(404).json({ error: "not_found", message: "Kirim topilmadi" }); return null; }
    if (r.linked) { res.status(409).json({ error: "linked", message: "Bu kirim buyurtmaga bog'langan — avval bog'lashni yeching" }); return null; }
    return r;
  };
  const incWallet = (r) => `${{ naqd: "Naqd", karta: "Karta", bank: "Bank" }[payType(r.to?.type)] || "Naqd"} ${NAME[r.to?.line] || ""}`.trim();
  const incRecon = (pairs) => { const seen = new Set(); for (const [line, date, type] of pairs) { const k = `${line}|${date}`; if (payType(type) !== "naqd" || !LINES.includes(line) || !date || date === today() || seen.has(k)) continue; seen.add(k); try { reconcile(line, date); } catch { /* */ } } };
  app.post("/api/kassa/income/edit", requireAuth, atomic.route((req, res) => {
    const emp = adminOnly(req, res); if (!emp) return;
    const reason = incReason(req, res); if (!reason) return;
    const all = list("uvix:transfers");
    const r = incFind(all, req.body?.id, res); if (!r) return;
    if (r.deletedAt) return res.status(400).json({ error: "deleted", message: "O'chirilgan kirim — avval tiklang" });
    const b = req.body || {};
    const amount = b.amount == null ? Math.round(Number(r.amount) || 0) : Math.round(Number(b.amount));
    if (!(amount > 0) || amount > 10_000_000_000) return res.status(400).json({ error: "bad_amount", message: "Summani to'g'ri kiriting" });
    const date = b.date == null ? r.date : String(b.date);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > today()) return res.status(400).json({ error: "bad_date", message: "Sana noto'g'ri (kelajak sana bo'lmaydi)" });
    const line = b.line == null ? (r.to?.line || "UVIXPRINT") : String(b.line);
    if (!LINES.includes(line)) return res.status(400).json({ error: "bad_line", message: "Korxona noto'g'ri" });
    const type = b.type == null ? payType(r.to?.type) : String(b.type);
    if (!["naqd", "karta", "bank"].includes(type)) return res.status(400).json({ error: "bad_type", message: "Hamyon noto'g'ri" });
    const note = b.note == null ? (r.note || "") : String(b.note).trim().slice(0, 200);
    const before = { amount: Math.round(Number(r.amount) || 0), date: r.date, line: r.to?.line || "UVIXPRINT", type: payType(r.to?.type), note: r.note || "" };
    const after = { amount, date, line, type, note: note || "Boshqa kirim" };
    const ch = Object.keys(after).filter((k) => String(after[k]) !== String(before[k]));
    if (!ch.length) return res.status(400).json({ error: "no_change", message: "Hech narsa o'zgarmadi" });
    const at = now().toISOString();
    r.amount = amount; r.date = date; r.to = { ...(r.to || {}), line, type }; r.note = after.note;
    r.edits = [...(Array.isArray(r.edits) ? r.edits : []), { at, by: emp.name, reason, from: Object.fromEntries(ch.map((k) => [k, before[k]])) }].slice(-20);
    r.editedAt = at; r.editedBy = emp.name;
    write("uvix:transfers", all);
    incRecon([[before.line, before.date, before.type], [line, date, type]]);
    const lbl = { amount: "summa", date: "sana", line: "korxona", type: "hamyon", note: "izoh" };
    audit(emp.name, `Kirim tahrirlandi: ${ch.map((k) => `${lbl[k]} ${k === "amount" ? fmt(before[k]) : before[k] || "—"} → ${k === "amount" ? fmt(after[k]) : after[k]}`).join(", ")} (${incWallet(r)}) · sabab: ${reason}`);
    res.json({ ok: true, income: r, transfers: list("uvix:transfers") });
  }));
  app.post("/api/kassa/income/delete", requireAuth, atomic.route((req, res) => {
    const emp = adminOnly(req, res); if (!emp) return;
    const reason = incReason(req, res); if (!reason) return;
    const all = list("uvix:transfers");
    const r = incFind(all, req.body?.id, res); if (!r) return;
    if (r.deletedAt) return res.status(400).json({ error: "deleted", message: "Allaqachon o'chirilgan" });
    const at = now().toISOString();
    r.deletedAt = at; r.deletedBy = emp.name; r.removed = { at, by: emp.name, reason };
    write("uvix:transfers", all);
    incRecon([[r.to?.line, r.date, r.to?.type]]);
    audit(emp.name, `Kirim o'chirildi: +${fmt(r.amount)} so'm (${r.date}, ${incWallet(r)}) «${r.note || "Boshqa kirim"}» · sabab: ${reason}`);
    res.json({ ok: true, transfers: list("uvix:transfers") });
  }));
  app.post("/api/kassa/income/restore", requireAuth, atomic.route((req, res) => {
    const emp = adminOnly(req, res); if (!emp) return;
    const all = list("uvix:transfers");
    const r = incFind(all, req.body?.id, res); if (!r) return;
    if (!r.deletedAt || !r.removed) return res.status(400).json({ error: "not_removed", message: "Bu kirim o'chirilmagan" });
    const was = r.removed;
    delete r.deletedAt; delete r.deletedBy; delete r.removed;
    r.restored = { at: now().toISOString(), by: emp.name, was };
    write("uvix:transfers", all);
    incRecon([[r.to?.line, r.date, r.to?.type]]);
    audit(emp.name, `Kirim tiklandi: +${fmt(r.amount)} so'm (${r.date}, ${incWallet(r)}) «${r.note || "Boshqa kirim"}»`);
    res.json({ ok: true, transfers: list("uvix:transfers") });
  }));
  app.get("/api/kassa/calendar", requireAuth, (req, res) => {
    const line = calGuard(req, res, req.query.line ? String(req.query.line) : null);
    if (!line) return;
    const t = today();
    const ym = /^\d{4}-\d{2}$/.test(String(req.query.ym || "")) && String(req.query.ym) <= ymOf(t) ? String(req.query.ym) : ymOf(t);
    const data = { orders: list("uvix:orders"), txs: list("uvix:transactions"), transfers: list("uvix:transfers") };
    const start = startFor(data.transfers, line, endOf(ym));
    const days = [];
    let mIn = 0, mOut = 0, mDiffs = 0, uncounted = 0;
    const mi = monthInsights(data, line, ym, t, start);
    const extra = (date) => ({ ...(mi.pins.has(date) ? { pins: mi.pins.get(date) } : {}), ...(mi.proms.has(date) ? { proms: mi.proms.get(date) } : {}) });
    for (let dd = 1; dd <= daysIn(ym); dd++) {
      const date = `${ym}-${String(dd).padStart(2, "0")}`;
      if (date > t) { days.push({ date, future: true, ...extra(date) }); continue; }
      if (start && date < start) { days.push({ date, before: true }); continue; }
      const d = cashDay(data.orders, data.txs, data.transfers, line, date);
      const mark = d.count ? (d.count.diff ? "diff" : "ok") : d.in || d.out || d.tr ? "wait" : "";
      if (mark === "wait") uncounted++;
      mIn += d.in; mOut += d.out; mDiffs += d.diffs;
      days.push({ date, in: d.in, out: d.out, tr: d.tr, net: d.in - d.out + d.tr, open: d.open, close: d.expected, mark,
        count: d.count ? { counted: d.count.counted, expected: d.count.expected, diff: d.count.diff, note: d.count.note || "", by: d.count.createdBy || "" } : null,
        ...(mi.ax.has(date) ? { ax: mi.ax.get(date).ratio } : {}), ...(mi.rep.marked.has(date) ? { rep: true } : {}), ...extra(date) });
    }
    // 📌 taklif — bittadan (eng kattasi)
    const suggest = ins.findRecurring(data.txs, line, t, recCfg(), lineOfTx(orderLines(data.orders)))[0] || null;
    const alert = mi.rep.alert ? { ...mi.rep.alert, text: alertText(line, mi.rep.alert).replace(/<[^>]+>/g, "").replace(/^🔁\s*/, "") } : null;
    const now0 = day(line);
    res.json({ line, lines: calLines(req), ym, today: t, start: start || null, days, month: { in: mIn, out: mOut, diffs: mDiffs, uncounted },
      now: { open: now0.open, in: now0.in, out: now0.out, expected: now0.expected, counted: now0.count ? now0.count.counted : null }, ro: !!req.user.ro, backDays: BACK_DAYS, closed: closedNote(line, ym),
      insights: { alert, suggest, expected: ym === ymOf(t) ? mi.expected : null },
      categories: (() => { const c = readJson("uvix:categories", null); return c && typeof c === "object" && !Array.isArray(c) ? Object.fromEntries(Object.entries(c).filter(([k]) => k !== "Shaxsiy").map(([k, v]) => [k, Array.isArray(v) ? v : []])) : {}; })(),
      user: { name: req.user.name, role: req.user.role } });
  });
  app.get("/api/kassa/day", requireAuth, (req, res) => {
    const line = calGuard(req, res, String(req.query.line || ""));
    if (!line) return;
    const date = String(req.query.date || "");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > ins.addDays(today(), 92)) return res.status(400).json({ error: "bad_date", message: "Sana noto'g'ri" });
    if (date > today()) { // kelajak kuni — faqat 📌 va 💰
      const data = { orders: list("uvix:orders"), txs: list("uvix:transactions"), transfers: list("uvix:transfers") };
      const mi = monthInsights(data, line, ymOf(date), today(), startFor(data.transfers, line, endOf(ymOf(date))));
      return res.json({ line, date, label: dayLabel(date), future: true, open: 0, in: 0, out: 0, tr: 0, expected: 0, canAdd: false, ax: null, rep: null, pins: mi.pins.get(date) || [], proms: mi.proms.get(date) || [], count: null, entries: [] });
    }
    const d = day(line, date);
    let bal = d.open;
    const raw = dayEntries(line, date), seen = cashApp.look(raw, empOfReq(req));
    const entries = raw.map((e, i) => { bal += e.a; return { at: e.at || null, hm: e.hm || "", kind: e.kind, label: e.label || e.t, amount: e.a, who: e.who || "", via: e.via || "", proof: e.proof || null, bal, title: seen[i].title, sub: seen[i].sub, pic: seen[i].pic, avatar: seen[i].avatar }; });
    const data = { orders: list("uvix:orders"), txs: list("uvix:transactions"), transfers: list("uvix:transfers") };
    const mi = monthInsights(data, line, ymOf(date), today(), startFor(data.transfers, line, endOf(ymOf(date))));
    let ax = null;
    if (mi.ax.has(date)) {
      const a = mi.ax.get(date);
      const top = entries.filter((e) => e.amount < 0).sort((x, y) => x.amount - y.amount)[0];
      ax = { ...a, top: top ? { label: top.label, amount: -top.amount, share: Math.round((-top.amount / a.out) * 100) } : null };
    }
    const rep = mi.rep.marked.has(date) ? (mi.rep.alert && mi.rep.alert.dates.includes(date) ? alertText(line, mi.rep.alert).replace(/<[^>]+>/g, "").replace(/^🔁\s*/, "") : "Bu kunning farqi takroriy farqlar qatorida") : null;
    res.json({ line, date, label: dayLabel(date), open: d.open, in: d.in, out: d.out, tr: d.tr, expected: d.expected, canAdd: canBack(date) && !req.user.ro && !locked(req.user, date), closed: date < closedTill(data.transfers, line) ? monthName(date) : null,
      ax, rep, pins: mi.pins.get(date) || [], proms: mi.proms.get(date) || [],
      count: d.count ? { counted: d.count.counted, expected: d.count.expected, diff: d.count.diff, note: d.count.note || "", by: d.count.createdBy || "", at: d.count.createdAt } : null, entries });
  });
  // Bir qatorli yozuvni tushunish: «−45k taksi», «+250 000 Jahongir», «+300 000»
  app.post("/api/kassa/parse", requireAuth, (req, res) => {
    if (!calLines(req).length) return res.status(403).json({ error: "forbidden" });
    let text = String(req.body?.text || "").trim().slice(0, 200).replace(/^[−–]/, "-");
    if (/^\d/.test(text)) text = `-${text}`; // belgisiz — chiqim deb olinadi
    const e = parseEntry(text);
    if (!e) return res.json({ ok: false });
    if (!e.in) return res.json({ ok: true, kind: "expense", amount: e.amount, note: e.note, ...guessCategory(e.note, readJson("uvix:categories", null), keywords()) });
    const emp = empOfReq(req);
    const hits = e.note ? findOrders(e.note, emp).map((h) => ({ id: h.o.id, orderNumber: h.o.orderNumber, customer: h.o.customer, due: h.due, line: lineOfOrder(h.o) })) : [];
    res.json({ ok: true, kind: hits.length ? "pay" : "income", amount: e.amount, note: e.note, orders: hits });
  });
  app.get("/api/kassa/debtors", requireAuth, (req, res) => {
    const emp = empOfReq(req);
    if (!canCash(emp)) return res.status(403).json({ error: "forbidden" });
    res.json({ debtors: debtors(emp) });
  });
  // Yozuv qo'shish (mini-ilova): { kind: expense|income|pay, amount, note, category, subcategory, line, date, orderId }
  const appUndo = new Map(); // id → { kind, id, orderId, line, date, userId, at }
  app.post("/api/kassa/entry", requireAuth, (req, res) => {
    if (req.user.ro) return res.status(403).json({ error: "readonly", message: "Ko'rish rejimida saqlab bo'lmaydi" });
    const b = req.body || {};
    const emp = empOfReq(req);
    if (!canCash(emp)) return res.status(403).json({ error: "forbidden", message: "Faqat rahbar va menejer" });
    const amount = Math.round(Number(b.amount) || 0);
    if (!(amount > 0) || amount > 10_000_000_000) return res.status(400).json({ error: "bad_amount", message: "Summani kiriting" });
    const date = b.date ? String(b.date) : today();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !canBack(date)) return res.status(400).json({ error: "bad_date", message: `Faqat so'nggi ${BACK_DAYS} kunga yozish mumkin` });
    const kind = ["expense", "income", "pay"].includes(b.kind) ? b.kind : null;
    if (!kind) return res.status(400).json({ error: "bad_kind" });
    try {
      let r;
      if (kind === "pay") {
        mustOpen(emp, date);
        const x = quotes.payOrderCash(String(b.orderId || ""), amount, emp, "Mini-ilova", date, "tgapp");
        const line = lineOfOrder(x.order);
        if (!linesOf(emp).includes(line)) throw Object.assign(new Error("Bu yo'nalish buyurtmasi emas"), { status: 403 });
        r = { kind: "pay", id: x.payment.id, orderId: x.order.id, line, date, amount, label: `${x.order.customer} · ${x.order.orderNumber}`, due: x.due };
      } else {
        const line = linesOf(emp).includes(String(b.line)) ? String(b.line) : lineFor(emp);
        const note = String(b.note || "").trim().slice(0, 200);
        if (kind === "expense") {
          const cats = readJson("uvix:categories", null);
          const g = b.category && (!cats || Object.prototype.hasOwnProperty.call(cats, String(b.category))) ? { category: String(b.category), subcategory: String(b.subcategory || b.category) } : guessCategory(note, cats, keywords());
          const tx = recordExpense({ line, amount, note, ...g, user: emp, date, via: "tgapp" });
          r = { kind: "exp", id: tx.id, line, date, amount, label: g.subcategory || g.category };
        } else {
          const rec = recordIncome({ line, amount, note, user: emp, date, via: "tgapp" });
          r = { kind: "inc", id: rec.id, line, date, amount, label: note || "Boshqa kirim" };
        }
      }
      if (date !== today()) reconcile(r.line, date);
      appUndo.set(r.id, { ...r, userId: emp.id, at: Date.now() });
      touch(emp, r.kind === "pay" ? null : r.line);
      res.json({ ok: true, record: r });
    } catch (e) { res.status(e.status || 400).json({ error: "bad_request", message: e.message }); }
  });
  app.post("/api/kassa/entry/undo", requireAuth, (req, res) => {
    const r = appUndo.get(String(req.body?.id || ""));
    if (!r || r.userId !== req.user.id || Date.now() - r.at > UNDO_MS) return res.status(400).json({ error: "expired", message: "Bekor qilish vaqti o'tdi — ilovadan o'zgartiring" });
    try {
      const emp = empOfReq(req);
      mustOpen(emp, r.date);
      if (r.kind === "exp") dropTx(r.id, emp);
      else if (r.kind === "inc") { const all = list("uvix:transfers"); const t = all.find((x) => x && x.id === r.id); if (t) { t.deletedAt = now().toISOString(); t.deletedBy = emp.name; write("uvix:transfers", all); } }
      else quotes.undoCashPayment(r.orderId, r.id, emp);
      appUndo.delete(r.id);
      if (r.date !== today()) reconcile(r.line, r.date);
      audit(emp.name, `Mini-ilova: bekor qilindi ${fmt(r.amount)} so'm (${r.kind === "exp" ? "rasxod" : r.kind === "inc" ? "kirim" : "to'lov"})`);
      res.json({ ok: true });
    } catch (e) { res.status(400).json({ error: "bad_request", message: e.message }); }
  });

  // ---- kalit so'zlar (Kategoriyalar bo'limi) ----
  const canCats = (req) => req.user.role === "admin" || (req.can ? req.can("categories.manage") : false);
  app.get("/api/kassa/keywords", requireAuth, (req, res) => res.json({ keywords: cleanKeywords(keywords(), readJson("uvix:categories", null)) }));
  app.put("/api/kassa/keywords", requireAuth, (req, res) => {
    if (!canCats(req)) return res.status(403).json({ error: "forbidden", message: "Kategoriyalarni boshqarish huquqi yo'q" });
    const kw = cleanKeywords(req.body?.keywords, readJson("uvix:categories", null));
    write(KEY_KW, kw);
    audit(req.user.name, `Kategoriya kalit so'zlari o'zgartirildi (${Object.keys(kw).length} ta bo'lim)`);
    res.json({ keywords: kw });
  });

  // ---- 183: shablonlar (Sozlamalar → Kassa boti) ----
  app.get("/api/kassa/templates", requireAuth, (req, res) => {
    if (!canCash(req.user)) return res.status(403).json({ error: "forbidden" });
    const v = readJson(KEY_TPL, null);
    const cfg = v && Array.isArray(v.items) ? cleanTemplates(v) : { items: DEFAULT_TEMPLATES, confirmOver: v ? cleanTemplates(v).confirmOver : 2_000_000 };
    res.json({ ...cfg, use: state().use || {} });
  });
  app.put("/api/kassa/templates", requireAuth, (req, res) => {
    if (req.user.role !== "admin") return res.status(403).json({ error: "forbidden", message: "Faqat rahbar o'zgartiradi" });
    const cfg = cleanTemplates(req.body || {});
    write(KEY_TPL, cfg);
    audit(req.user.name, `Kassa boti shablonlari o'zgartirildi (${cfg.items.length} ta, tasdiq ${fmt(cfg.confirmOver)} dan)`);
    res.json({ ...cfg, use: state().use || {} });
  });

  // ---- bot ----
  const sessions = new Map(); // chatId → { step, draft, at }
  const sess = (chatId) => { const s = sessions.get(chatId); if (s && Date.now() - s.at > SESSION_TTL) { sessions.delete(chatId); return null; } return s || null; };
  const setSess = (chatId, s) => sessions.set(chatId, { ...s, at: Date.now() });
  const btn = (text, data) => ({ text, callback_data: data });
  // 185: guruhdagi «💵 Naqd pul» mavzusi — kalit «g:<guruh>:<mavzu>:<xodim>» (har xodimning o'z suhbati), javob shu mavzuga
  const dest = (key) => {
    const k = String(key);
    if (!k.startsWith("g:")) return { chat_id: k };
    const [, chat, thread] = k.split(":");
    return { chat_id: chat, ...(thread && thread !== "0" ? { message_thread_id: Number(thread) } : {}) };
  };
  async function say(chatId, text, rows) {
    try { return await bot.api("sendMessage", { ...dest(chatId), text, parse_mode: "HTML", disable_web_page_preview: true, ...(rows ? { reply_markup: { inline_keyboard: rows } } : {}) }); } catch (e) { console.error("Kassa boti:", e.message); return null; }
  }
  const lineRows = (emp, prefix = "cb:l") => [linesOf(emp).map((l) => btn(`💵 ${NAME[l]} naqd`, `${prefix}:${l}`)), [btn("Bekor", "cb:no")]];

  // ---- 187: naqd kalendari («💵 Kassa») ----
  // Kun belgisi: 🟢 sanalgan va mos · 🔴 sanalganda farq · ⚠ harakat bor, sanalmagan · "" — harakat yo'q
  const OY = ["Yanvar", "Fevral", "Mart", "Aprel", "May", "Iyun", "Iyul", "Avgust", "Sentabr", "Oktabr", "Noyabr", "Dekabr"];
  const HAFTA = ["yakshanba", "dushanba", "seshanba", "chorshanba", "payshanba", "juma", "shanba"];
  const BACK_DAYS = 31;
  const ymOf = (d) => d.slice(0, 7);
  const addMonth = (ym, n) => { const [y, m] = ym.split("-").map(Number); const x = new Date(Date.UTC(y, m - 1 + n, 1)); return x.toISOString().slice(0, 7); };
  const daysIn = (ym) => { const [y, m] = ym.split("-").map(Number); return new Date(Date.UTC(y, m, 0)).getUTCDate(); };
  const dayLabel = (date) => { const x = new Date(`${date}T12:00:00Z`); return `${x.getUTCDate()}-${OY[x.getUTCMonth()].toLowerCase()}, ${HAFTA[x.getUTCDay()]}`; };
  const canBack = (date) => { const x = new Date(`${today()}T12:00:00Z`); x.setUTCDate(x.getUTCDate() - BACK_DAYS); return date >= x.toISOString().slice(0, 10) && date <= today(); };
  const endOf = (ym) => `${ym}-${String(daysIn(ym)).padStart(2, "0")}`;
  function dayMark(line, date, data) {
    const d = cashDay(data.orders, data.txs, data.transfers, line, date);
    if (d.count) return d.count.diff ? "🔴" : "🟢";
    return d.in || d.out || d.tr ? "⚠" : "";
  }
  function calRows(emp, line, ym) {
    const data = { orders: list("uvix:orders"), txs: list("uvix:transactions"), transfers: list("uvix:transfers") };
    const t = today(), start = startFor(data.transfers, line, endOf(ym));
    const rows = [];
    const ls = linesOf(emp);
    if (ls.length > 1) rows.push(ls.map((l) => btn(`${l === line ? "● " : ""}${NAME[l]} naqd`, `cal:m:${l}:${ym}`)));
    const [y, m] = ym.split("-").map(Number);
    const next = addMonth(ym, 1);
    rows.push([btn("‹", `cal:m:${line}:${addMonth(ym, -1)}`), btn(`${OY[m - 1]} ${y}`, "cal:n"), btn(next <= ymOf(t) ? "›" : " ", next <= ymOf(t) ? `cal:m:${line}:${next}` : "cal:n")]);
    rows.push(["Du", "Se", "Ch", "Pa", "Ju", "Sh", "Ya"].map((w) => btn(w, "cal:n")));
    const first = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7; // dushanbadan
    let row = Array.from({ length: first }, () => btn(" ", "cal:n"));
    for (let dd = 1; dd <= daysIn(ym); dd++) {
      const date = `${ym}-${String(dd).padStart(2, "0")}`;
      if (date > t) row.push(btn(`${dd}`, "cal:n"));
      else {
        const mk = start && date < start ? "" : dayMark(line, date, data);
        row.push(btn(`${date === t ? "·" : ""}${dd}${mk}`, `cal:d:${line}:${date}`));
      }
      if (row.length === 7) { rows.push(row); row = []; }
    }
    if (row.length) { while (row.length < 7) row.push(btn(" ", "cal:n")); rows.push(row); }
    return rows;
  }
  function kassaText(line) {
    const d = day(line);
    // 213 (B-14): «Naqd $» bo'lsa — alohida qator (dollarda)
    let usdLine = "";
    try { const kk = computeKassa(list("uvix:orders"), list("uvix:transactions"), list("uvix:transfers"))[line]; if (kk?.usd && (kk.usd.in || kk.usd.bal)) usdLine = `\n💵 Naqd $: <b>$${String(kk.usd.bal).replace(".", ",")}</b>`; } catch { /* ixtiyoriy */ }
    const cn = closedNote(line), shutLine = cn && nextMonth1(cn.month).slice(0, 7) === ymOf(today()) ? `\n🔒 ${cn.name} ${fmt(cn.sum)} bilan yopilgan: ${cn.text}` : "";
    const st = d.count ? (d.count.diff ? `🔴 sanalgan: ${fmt(d.count.counted)} (farq ${sgn(d.count.diff)})` : `🟢 sanalgan: ${fmt(d.count.counted)} — mos`) : "⚠ bugun hali sanalmagan";
    return `💵 <b>${NAME[line]} naqd · bugun, ${dayLabel(today())}</b>\nErtalab: ${fmt(d.open)} · Kirim: <b>+${fmt(d.in)}</b> · Chiqim: <b>−${fmt(d.out)}</b>${d.tr ? ` · O'tkazma: ${sgn(d.tr)}` : ""}\nKassada bo'lishi kerak: <b>${fmt(d.expected)}</b>${usdLine}\n${st}${shutLine}\n<i>🟢 mos · 🔴 farq · ⚠ sanalmagan · kunni bosing</i>`;
  }
  // 188: mini-ilova tugmasi — faqat shaxsiy chatda (Telegram guruhda web_app tugmasiga ruxsat bermaydi)
  const appUrl = (page = "kassa") => { const u = typeof webAppUrl === "function" ? webAppUrl() : webAppUrl; return u ? `${String(u).replace(/\/$/, "")}/tg/${page}` : null; };
  const appRow = (chatId, page) => (appUrl() && !String(chatId).startsWith("g:") ? [[{ text: page ? "📅 Kalendarni ochish" : "UVIX kassa ilovasi", web_app: { url: appUrl(page) } }]] : []);
  const menuBtnSet = new Set();
  const ensureAppMenu = (chatId) => {
    if (!appUrl() || String(chatId).startsWith("g:") || menuBtnSet.has(chatId)) return;
    menuBtnSet.add(chatId);
    bot.api("setChatMenuButton", { chat_id: chatId, menu_button: { type: "web_app", text: "UVIX kassa", web_app: { url: appUrl() } } }).catch(() => {});
  };
  function kassaView(emp, line, ym) {
    line = linesOf(emp).includes(line) ? line : lineFor(emp);
    ym = /^\d{4}-\d{2}$/.test(String(ym || "")) && ym <= ymOf(today()) ? ym : ymOf(today());
    const rows = calRows(emp, line, ym);
    if (!day(line).count) rows.push([btn("🧮 ✓ Bugun mos", `cnt:ok:${line}`), btn("🧮 Boshqa summa", `cnt:x:${line}`)]);
    return { text: kassaText(line), rows };
  }
  // Kun yozuvlari: kim, qachon, nima uchun, qancha (shu kassa, naqd)
  function dayEntries(line, date) {
    const orders = list("uvix:orders"), txs = list("uvix:transactions"), transfers = list("uvix:transfers");
    const byId = new Map(orders.filter(Boolean).map((o) => [o.id, lineOfOrder(o)]));
    const hm = (iso) => (iso ? localNow(new Date(iso)).hm : "");
    const out = [];
    for (const o of orders) {
      if (!o || o.deletedAt || lineOfOrder(o) !== line) continue;
      for (const p of o.payments || []) if (p && isFactPay(p) && p.date === date && payType(p.paymentType) === "naqd" && p.cur !== "usd") out.push({ at: p.createdAt, t: `${o.customer} · ${o.orderNumber}`, a: Number(p.amount) || 0, kind: "pay", label: `${o.customer} · ${o.orderNumber}`, who: p.createdBy || "", via: p.fact?.via === "bot" ? "bot" : p.fact?.via === "tgapp" ? "mini" : "ilova", id: p.id, orderId: o.id });
    }
    for (const x of txs) {
      if (!x || x.deletedAt || x.date !== date || payType(x.paymentType) !== "naqd") continue;
      let l = LINES.includes(x.paidFrom) ? x.paidFrom : LINES.includes(x.line) ? x.line : x.relatedOrderId && byId.has(x.relatedOrderId) ? byId.get(x.relatedOrderId) : "UVIXPRINT";
      if (l !== line) continue;
      const lb = `${x.subcategory && x.subcategory !== x.category && !/^Boshqa/i.test(x.subcategory) ? x.subcategory : x.category || "Rasxod"}${x.note ? ` (${String(x.note).slice(0, 24)})` : ""}`;
      out.push({ at: x.createdAt, t: `${lb} · ${x.createdBy || ""}`, a: -(Number(x.amount) || 0), kind: "exp", label: lb, category: x.category || "", who: x.createdBy || "", via: x.source === "bot" ? "bot" : x.source === "tgapp" ? "mini" : "ilova", proof: x.proofUrl || null, id: x.id });
    }
    for (const r of transfers) {
      if (!r || r.deletedAt || r.date !== date) continue;
      if (r.kind === "income" && r.to?.line === line && payType(r.to?.type) === "naqd") out.push({ at: r.createdAt, t: `${r.note || "Boshqa kirim"} · ${r.createdBy || ""}`, a: Number(r.amount) || 0, kind: "inc", label: r.note || "Boshqa kirim", who: r.createdBy || "", via: r.via === "bot" ? "bot" : r.via === "tgapp" ? "mini" : "ilova", id: r.id });
      else if (!r.kind && payType(r.from?.type) === "naqd" && r.from?.line === line) out.push({ at: r.createdAt, t: `O'tkazma → ${NAME[r.to?.line] || ""} ${r.to?.type || ""}`, a: -(Number(r.amount) || 0) });
      else if (!r.kind && payType(r.to?.type) === "naqd" && r.to?.line === line) out.push({ at: r.createdAt, t: `O'tkazma ← ${NAME[r.from?.line] || ""} ${r.from?.type || ""}`, a: Number(r.amount) || 0 });
    }
    return out.sort((a, b) => String(a.at || "").localeCompare(String(b.at || ""))).map((e) => ({ ...e, hm: hm(e.at) }));
  }
  function dayView(line, date, offset = 0, emp = null) {
    const d = day(line, date);
    const es = dayEntries(line, date);
    const page = es.slice(offset, offset + 15);
    const lines = page.map((e) => `<code>${e.hm || "--:--"}</code> ${esc(e.t)} · <b>${e.a >= 0 ? "+" : "−"}${fmt(Math.abs(e.a))}</b>`);
    const cnt = d.count ? `\nSanaldi: <b>${fmt(d.count.counted)}</b> · ${d.count.diff ? `farq ${sgn(d.count.diff)} 🔴${d.count.note ? ` (izoh: «${esc(d.count.note)}»)` : ""}` : "mos 🟢"}` : es.length ? "\n⚠ sanalmagan" : "";
    const text = `📅 <b>${dayLabel(date)} · ${NAME[line]} naqd</b>\n${lines.length ? lines.join("\n") : "Yozuv yo'q."}${es.length > offset + 15 ? `\n… yana ${es.length - offset - 15} ta` : ""}\n\nErtalab ${fmt(d.open)} → kerak <b>${fmt(d.count ? d.count.expected : d.expected)}</b>${cnt}${date < closedTill(list("uvix:transfers"), line) ? `\n🔒 ${monthName(date)} yopilgan. Yozuv shu oyda qoladi, keyingi oy o'zgarmaydi.` : ""}${canBack(date) ? "" : "\n<i>Eski kun — yozuvni faqat UVIX ilovasidan qo'shasiz.</i>"}`;
    const rows = [];
    if (es.length > offset + 15) rows.push([btn(`Yana ${Math.min(15, es.length - offset - 15)} ta ›`, `cal:y:${line}:${date}:${offset + 15}`)]);
    if (canBack(date) && !(emp && locked(emp, date))) rows.push([btn("➖ Rasxod shu kunga", `cal:a:o:${line}:${date}`), btn("➕ Prixod shu kunga", `cal:a:i:${line}:${date}`)]);
    rows.push([btn("‹ Kalendar", `cal:m:${line}:${ymOf(date)}`)]);
    return { text, rows };
  }
  // O'tgan kunga yozuv qo'shilsa/o'chirilsa — shu kun (yoki undan keyingi birinchi sanalgan kun) sanashining farqi qayta hisoblanadi:
  // sanalgan summa o'zgarmaydi, «kerak» va farq yangilanadi → keyingi kunlar qoldig'i buzilmaydi.
  function reconcile(line, date) {
    const all = list("uvix:transfers");
    const counts = all.filter((r) => r && !r.deletedAt && r.kind === "count" && r.line === line && (r.type || "naqd") === "naqd" && r.date >= date)
      .sort((a, b) => (a.date === b.date ? String(b.createdAt).localeCompare(String(a.createdAt)) : a.date.localeCompare(b.date)));
    const rec = counts[0];
    if (!rec) return null;
    // Yopilgan oyga yozilgan yozuv keyingi oyning sanashiga tegmaydi
    if (activeCloses(all, line).some((c) => { const b = nextMonth1(c.month); return date < b && rec.date >= b; })) return null;
    // Sanalgan pulda o'sha paytdagi kassa bor edi (oy yopilishidan oldin sanalgan bo'lsa — oldingi oy puli bilan)
    const without = asOf(all.filter((r) => r !== rec), String(rec.createdAt || ""));
    const exp = cashDay(list("uvix:orders"), list("uvix:transactions"), without, line, rec.date).expected;
    if (rec.expected === exp) return rec;
    rec.expected = exp; rec.diff = rec.counted - exp; rec.reconciledAt = now().toISOString();
    write("uvix:transfers", all);
    return rec;
  }
  const dateCtx = new Map(); // chatId → { date, line, until } — keyingi bitta yozuv shu sanaga
  async function editOrSay(chatId, msgId, v) {
    if (msgId) {
      try { await bot.api("editMessageText", { ...dest(chatId), message_id: msgId, text: v.text, parse_mode: "HTML", reply_markup: { inline_keyboard: v.rows } }); return; } catch (e) { if (/not modified/i.test(String(e.message))) return; }
    }
    await say(chatId, v.text, v.rows);
  }
  async function onCal(chatId, emp, data, msgId) {
    const p = data.split(":");
    if (p[1] === "n") return;
    if (p[1] === "m") return editOrSay(chatId, msgId, kassaView(emp, p[2], p[3]));
    if (!linesOf(emp).includes(p[p[1] === "a" ? 3 : 2])) return;
    if (p[1] === "d") return editOrSay(chatId, msgId, dayView(p[2], p[3], 0, emp));
    if (p[1] === "y") return editOrSay(chatId, msgId, dayView(p[2], p[3], Number(p[4]) || 0, emp));
    if (p[1] === "a") {
      const [, , kind, line, date] = p;
      if (!canBack(date)) return say(chatId, "Eski kun — yozuvni faqat UVIX ilovasidan qo'shasiz.");
      if (locked(emp, date)) return say(chatId, `🔒 ${lockText(date)}.`);
      dateCtx.set(chatId, { date, line, until: Date.now() + 10 * 60 * 1000 });
      return kind === "o" ? showOut(chatId, date) : showIn(chatId, emp, date);
    }
  }

  // ---- 183: shablonlar, savolsiz yozish, ↩ Bekor ----
  const KEY_KW = "uvix:catKeywords";
  const keywords = () => readJson(KEY_KW, {}) || {};
  // «Turkum» bilan tuzatilganda — izohdagi birinchi so'z shu kategoriyaga eslab qolinadi
  function learnKeyword(note, category, subcategory) {
    const w = noteWords(note)[0];
    if (!w) return null;
    const kw = keywords();
    if (Object.values(kw).some((l) => (l || []).includes(w))) return null;
    const k = `${category}|${subcategory || category}`;
    kw[k] = [...(kw[k] || []), w].slice(0, 20);
    write(KEY_KW, kw);
    return w;
  }
  const tplCfg = () => { const v = readJson(KEY_TPL, null); return v && Array.isArray(v.items) ? cleanTemplates(v) : { items: DEFAULT_TEMPLATES, confirmOver: v ? cleanTemplates(v).confirmOver : 2_000_000 }; };
  const state = () => { const v = readJson(KEY_STATE, {}); return v && typeof v === "object" ? v : {}; };
  const lineFor = (emp) => { const ls = linesOf(emp); const last = state().last?.[emp.id]; return ls.length === 1 ? ls[0] : ls.includes(last) ? last : ls[0]; };
  function touch(emp, line, tplId, amount) {
    const st = state();
    if (line) st.last = { ...(st.last || {}), [emp.id]: line };
    if (tplId) {
      st.use = { ...(st.use || {}), [tplId]: (st.use?.[tplId] || 0) + 1 };
      const a = [amount, ...((st.amounts || {})[tplId] || []).filter((x) => x !== amount)].slice(0, 3);
      st.amounts = { ...(st.amounts || {}), [tplId]: a };
    }
    write(KEY_STATE, st);
  }
  const catsObj = () => { const c = readJson("uvix:categories", null); return c && typeof c === "object" && !Array.isArray(c) ? c : null; };
  function catOf(t) {
    const cats = catsObj();
    if (!cats || Object.prototype.hasOwnProperty.call(cats, t.category)) return { category: t.category, subcategory: t.subcategory || t.category };
    return guessCategory(`${t.name} ${t.subcategory}`, cats);
  }
  async function sendMenu(chatId, text) {
    try { await bot.api("sendMessage", { ...dest(chatId), text, parse_mode: "HTML", reply_markup: MENU_KB }); } catch (e) { console.error("Kassa boti:", e.message); }
  }
  async function ensureMenu(chatId, emp) {
    const st = state();
    const mk = String(chatId).startsWith("g:") ? String(chatId).split(":").slice(0, 3).join(":") : emp.id;
    if (st.menu?.[mk]) return;
    st.menu = { ...(st.menu || {}), [mk]: now().toISOString() };
    write(KEY_STATE, st);
    await sendMenu(chatId, `Pastdagi tugmalar: <b>${MENU.out} · ${MENU.in} · ${MENU.kassa}</b> — naqd pulni 1–2 bosishda yozing.`);
    if (appUrl() && !String(chatId).startsWith("g:")) bot.api("setChatMenuButton", { chat_id: chatId, menu_button: { type: "web_app", text: "UVIX kassa", web_app: { url: appUrl() } } }).catch(() => {});
  }
  const recent = new Map(); // yozuv id → { kind, id, orderId, paymentId, line, at, empId }
  const other = (l) => LINES.find((x) => x !== l);
  function savedRows(emp, r) {
    const row = [btn("↩ Bekor", `cb:u:${r.id}`)];
    if (r.kind !== "pay" && linesOf(emp).length > 1) row.push(btn(`⇄ ${NAME[other(r.line)]}`, `cb:x:${r.id}`));
    if (r.kind === "exp") row.push(btn("Turkum", `cb:k:${r.id}`));
    return [row];
  }
  function savedText(r) {
    let c = `\nKassada: <b>${fmt(day(r.line).expected)}</b>`;
    if (r.date) {
      const dd = day(r.line, r.date);
      c = `\n📅 <b>${dayLabel(r.date)}</b> sanasiga yozildi` + (dd.count ? `\n${dayLabel(r.date).split(",")[0]}: kerak ${fmt(dd.count.expected)} · sanalgan ${fmt(dd.count.counted)} → ${dd.count.diff ? `farq ${sgn(dd.count.diff)} 🔴` : "<b>mos 🟢</b>"}` : "");
    }
    if (r.kind === "exp") { const t = list("uvix:transactions").find((x) => x && x.id === r.id); return `✅ Yozildi: <b>−${fmt(r.amount)}</b> · ${esc(t?.category || "")}${t?.subcategory && t.subcategory !== t.category ? ` / ${esc(t.subcategory)}` : ""}${t?.note ? ` (${esc(t.note)})` : ""} · ${NAME[r.line]} naqd${c}`; }
    if (r.kind === "inc") { const t = list("uvix:transfers").find((x) => x && x.id === r.id); return `✅ Yozildi: <b>+${fmt(r.amount)}</b> · ${esc(t?.note || "Boshqa kirim")} · ${NAME[r.line]} naqd${c}`; }
    return `✅ <b>+${fmt(r.amount)}</b> naqd → ${esc(r.orderNumber)} · ${esc(r.customer)} · ${r.due > 0 ? `qarz qoldi ${fmt(r.due)}` : "qarz yopildi"} ✓ Fakt${c}`;
  }
  async function showSaved(chatId, emp, r, extra = "") { r.at = Date.now(); r.empId = emp.id; recent.set(r.id, r); await say(chatId, savedText(r) + extra, savedRows(emp, r)); }
  // «Material» rasxodi yozildi — qaysi buyurtmaga ekanini so'raymiz
  async function askMaterial(chatId, emp, txId) {
    const t = ask && list("uvix:transactions").find((x) => x && x.id === txId && !x.deletedAt);
    if (t && t.category === "Material" && !t.relatedOrderId) await ask.startMaterial(chatId, emp, t);
  }
  // d: { kind: "expense"|"income"|"pay", amount, note, category, subcategory, orderId, line, tplId }
  async function quickSave(chatId, emp, d) {
    sessions.delete(chatId);
    const dc = dateCtx.get(chatId);
    if (dc && Date.now() < dc.until && !d.date) { d.date = dc.date; if (d.kind !== "pay" && !d.line) d.line = dc.line; }
    dateCtx.delete(chatId);
    if (d.date === today()) delete d.date;
    if (d.kind !== "pay") d.line = d.line || lineFor(emp);
    if (tplCfg().confirmOver > 0 && d.amount > tplCfg().confirmOver) return askConfirm(chatId, { draft: d });
    let r;
    try {
      if (d.kind === "expense") { const tx = recordExpense({ line: d.line, amount: d.amount, note: d.note, category: d.category, subcategory: d.subcategory, user: emp, date: d.date, employeeId: d.employeeId }); r = { kind: "exp", id: tx.id, line: d.line, amount: d.amount }; }
      else if (d.kind === "income") { const rec = recordIncome({ line: d.line, amount: d.amount, note: d.note, user: emp, date: d.date }); r = { kind: "inc", id: rec.id, line: d.line, amount: d.amount }; }
      else { mustOpen(emp, d.date); const x = quotes.payOrderCash(d.orderId, d.amount, emp, "Kassa boti", d.date); r = { kind: "pay", id: x.payment.id, paymentId: x.payment.id, orderId: x.order.id, orderNumber: x.order.orderNumber, customer: x.order.customer, due: x.due, line: d.line || lineOfOrder(x.order), amount: d.amount }; }
      if (d.date) { r.date = d.date; reconcile(r.line, d.date); }
    } catch (err) { return say(chatId, `❌ Saqlanmadi: ${esc(err.message)}`); }
    touch(emp, r.kind === "pay" ? null : r.line, d.tplId, d.amount);
    await showSaved(chatId, emp, r, pay.afterText(chatId, emp, d));
    if (r.kind === "pay" && r.due > 0) await askPromise(chatId, r.orderId, r.due);
    if (r.kind === "pay") await ask.askHas(chatId, emp, r.orderId);
    if (r.kind === "exp" && !d.tplId) await maybeSuggest(chatId, d);
    if (r.kind === "exp") await askMaterial(chatId, emp, r.id);
  }
  // Bir xil xarajat 3 marta yozilsa — shablon taklifi
  const suggests = new Map(); // chatId → { category, subcategory, amount }
  async function maybeSuggest(chatId, d) {
    const key = `${d.category}|${d.subcategory}`;
    if (state().declined?.[key] || tplCfg().items.some((t) => t.category === d.category && (t.subcategory || t.category) === d.subcategory)) return;
    const since = new Date(now().getTime() - 30 * 86400000).toISOString();
    const same = list("uvix:transactions").filter((t) => t && !t.deletedAt && t.source === "bot" && t.category === d.category && t.subcategory === d.subcategory && String(t.createdAt || "") >= since);
    if (same.length < 3) return;
    const amts = same.slice(0, 3).map((t) => t.amount);
    suggests.set(chatId, { category: d.category, subcategory: d.subcategory, amount: amts.every((a) => a === amts[0]) ? amts[0] : null, name: (d.subcategory && !/^Boshqa/i.test(d.subcategory) ? d.subcategory : d.category).slice(0, 24) });
    const sg = suggests.get(chatId);
    await say(chatId, `💡 «${esc(sg.name)}» xarajatini shu oy ${same.length} marta yozdingiz. <b>Shablon qilaymi?</b>${sg.amount ? ` (${fmt(sg.amount)})` : ""}`, [[btn("Ha", "cb:sy"), btn("Yo'q", "cb:sn")]]);
  }
  function tplButtons(kind) {
    const use = state().use || {};
    const items = tplCfg().items.filter((t) => t.kind === kind).sort((a, b) => (use[b.id] || 0) - (use[a.id] || 0));
    const rows = [];
    for (let i = 0; i < items.length; i += 2) rows.push(items.slice(i, i + 2).map((t) => btn(`${t.emoji} ${t.name}${t.amount ? ` · ${short(t.amount)}` : ""}`, `cb:t:${t.id}`)));
    return rows;
  }
  async function showOut(chatId, date) {
    sessions.delete(chatId);
    if (!date) dateCtx.delete(chatId);
    await say(chatId, `${date ? `📅 <b>${dayLabel(date)}</b> sanasiga — ` : ""}Qaysi xarajat? Tugmani bosing yoki yozing, masalan: <b>-45 000 taksi</b>`, [...tplButtons("out"), [btn("Boshqa…", "cb:tx")]]);
  }
  function debtors(emp) {
    const ls = linesOf(emp);
    const paid = (o) => (o.payments || []).filter((p) => p && !p.deletedAt).reduce((a, p) => a + (p.amount || 0), 0);
    return list("uvix:orders").filter((o) => o && !o.deletedAt && ls.includes(o.subcategory === "UVONYX" ? "UVONYX" : "UVIXPRINT"))
      .map((o) => ({ id: o.id, orderNumber: o.orderNumber, customer: o.customer, due: Math.max(0, (o.agreementUzs || 0) - paid(o)), line: o.subcategory === "UVONYX" ? "UVONYX" : "UVIXPRINT", date: String(o.date || "") }))
      .filter((h) => h.due > 0).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5);
  }
  async function showIn(chatId, emp, date) {
    if (!date) dateCtx.delete(chatId);
    const hits = debtors(emp);
    setSess(chatId, { step: "pin", draft: { hits, date } });
    const rows = hits.map((h, i) => [btn(`${String(h.customer).slice(0, 24)} · ${dayLabel(h.date || today()).split(",")[0]} · qarz ${fmt(h.due)}`, `cb:pd:${i}`)]);
    await say(chatId, `${date ? `📅 <b>${dayLabel(date)}</b> sanasiga — ` : ""}${hits.length ? "Summani yozing, masalan <b>600 000</b>. Yoki qarzdorni tanlang:" : "Summani yozing, masalan <b>600 000</b>."}`, [...rows, ...tplButtons("in").map((r) => r.filter((b) => b.callback_data !== "cb:t:t-kirim")).filter((r) => r.length), [btn("🔎 Ism / raqam", "cb:ps"), btn("💼 Boshqa kirim", "cb:pi")]]);
  }
  async function askTplAmount(chatId, t, extra = {}) {
    const last = (state().amounts || {})[t.id] || [];
    setSess(chatId, { step: "tplamt", draft: { tplId: t.id, ...extra } });
    await say(chatId, `${t.emoji} ${esc(t.name)}${extra.who ? ` · ${esc(extra.who)}` : ""} — summa?`, last.length ? [last.map((a) => btn(fmt(a), `cb:a:${a}`))] : undefined);
  }
  function tplDraft(t, amount, who, whoId) {
    if (t.kind === "in") return { kind: "income", amount, note: t.name === "Boshqa kirim" ? "" : t.name, tplId: t.id };
    return { kind: "expense", amount, note: who || "", ...catOf(t), tplId: t.id, ...(whoId && t.category === "Xodimlar" ? { employeeId: whoId } : {}) };
  }
  async function onQuick(chatId, emp, data) {
    const s = sess(chatId);
    if (data.startsWith("cb:u:") || data.startsWith("cb:x:") || data.startsWith("cb:k:") || data.startsWith("cb:kc:")) {
      const parts = data.split(":"); const r = recent.get(parts[2]);
      if (!r || r.empId !== emp.id || Date.now() - r.at > UNDO_MS) { await say(chatId, "Bu yozuvni endi bot orqali o'zgartirib bo'lmaydi (5 daqiqa o'tdi). Ilovadan o'zgartiring."); return true; }
      if (parts[1] === "u") {
        try {
          mustOpen(emp, r.date);
          if (r.kind === "exp") { const raw = getStmt.get("uvix:transactions")?.value || "[]"; const txs = list("uvix:transactions"); const t = txs.find((x) => x && x.id === r.id); if (t) { for (const x of t.splitGroup ? txs.filter((y) => y && !y.deletedAt && y.splitGroup === t.splitGroup) : [t]) { x.deletedAt = now().toISOString(); x.deletedBy = emp.name; } const next = write("uvix:transactions", txs); try { onExpensesWritten(raw, next); } catch { /* */ } } }
          else if (r.kind === "inc") { const all = list("uvix:transfers"); const t = all.find((x) => x && x.id === r.id); if (t) { t.deletedAt = now().toISOString(); t.deletedBy = emp.name; write("uvix:transfers", all); } }
          else quotes.undoCashPayment(r.orderId, r.paymentId, emp);
        } catch (err) { await say(chatId, `❌ ${esc(err.message)}`); return true; }
        recent.delete(r.id);
        if (r.date) reconcile(r.line, r.date);
        audit(emp.name, `Kassa boti: bekor qilindi ${fmt(r.amount)} so'm (${r.kind === "exp" ? "rasxod" : r.kind === "inc" ? "kirim" : "to'lov"})`);
        await say(chatId, `↩ Bekor qilindi — ${fmt(r.amount)} so'm o'chirildi.\nKassada: <b>${fmt(day(r.line).expected)}</b>`);
        return true;
      }
      if (parts[1] === "x" && r.kind !== "pay") {
        const to = other(r.line);
        if (!linesOf(emp).includes(to)) return true;
        if (r.kind === "exp") { const txs = list("uvix:transactions"); const t = txs.find((x) => x && x.id === r.id); if (t) { if (t.paidFrom) t.paidFrom = to; else t.line = to; write("uvix:transactions", txs); } }
        else { const all = list("uvix:transfers"); const t = all.find((x) => x && x.id === r.id); if (t) { t.to = { ...(t.to || {}), line: to }; write("uvix:transfers", all); } }
        r.line = to; touch(emp, to);
        await say(chatId, savedText(r), savedRows(emp, r));
        return true;
      }
      if (parts[1] === "k" && r.kind === "exp") {
        const names = catsObj() ? Object.keys(catsObj()).filter((c) => c !== "Shaxsiy").slice(0, 16) : ["Material", "Kraska", "Logistika", "Ijara", "Kommunal", "Xodimlar", "Marketing", "Ta'mirlash", "Boshqa"];
        r.catNames = names;
        const rows = []; for (let i = 0; i < names.length; i += 2) rows.push(names.slice(i, i + 2).map((c, j) => btn(c, `cb:kc:${r.id}:${i + j}`)));
        await say(chatId, "Turkumni tanlang:", rows);
        return true;
      }
      if (parts[1] === "kc" && r.kind === "exp") {
        const c = (r.catNames || [])[Number(parts[3])]; if (!c) return true;
        const subs = Array.isArray(catsObj()?.[c]) ? catsObj()[c] : [];
        const txs = list("uvix:transactions"); const t = txs.find((x) => x && x.id === r.id);
        let learned = null;
        if (t) { t.category = c; t.subcategory = subs.find((x) => /^Boshqa/i.test(x)) || subs[0] || c; write("uvix:transactions", txs); learned = learnKeyword(t.note, t.category, t.subcategory); }
        await say(chatId, savedText(r) + (learned ? `\n🔑 «${esc(learned)}» so'zi eslab qolindi — keyingi safar o'zi ${esc(c)} bo'ladi.` : ""), savedRows(emp, r));
        if (c === "Material") await askMaterial(chatId, emp, r.id);
        return true;
      }
      return true;
    }
    if (data === "cb:tx") { await say(chatId, "Yozing, masalan: <b>-45 000 taksi</b> yoki <b>-180000 plyonka</b>"); return true; }
    if (data === "cb:ps") { await say(chatId, "Mijoz ismi yoki buyurtma raqami bilan yozing, masalan: <b>+500 000 Aziz</b>"); return true; }
    if (data === "cb:pi") { setSess(chatId, { step: "inamt", draft: {} }); await say(chatId, "Summa va izoh, masalan: <b>300 000 sherikdan</b>"); return true; }
    if (data.startsWith("cb:t:")) {
      const t = tplCfg().items.find((x) => x.id === data.slice(5));
      if (!t) { await say(chatId, "Bu shablon o'chirilgan."); return true; }
      if (t.who) {
        const ws = activeEmps().filter((e) => e.id !== emp.id).slice(0, 40).map((e) => ({ id: e.id, name: e.name }));
        setSess(chatId, { step: "who", draft: { tplId: t.id, ws } });
        const rows = []; for (let i = 0; i < ws.length; i += 2) rows.push(ws.slice(i, i + 2).map((w, j) => btn(w.name, `cb:w:${i + j}`)));
        await say(chatId, `${t.emoji} ${esc(t.name)} — kimga?`, rows);
        return true;
      }
      if (t.amount) { await quickSave(chatId, emp, tplDraft(t, t.amount)); return true; }
      await askTplAmount(chatId, t);
      return true;
    }
    if (data.startsWith("cb:w:") && s?.step === "who") {
      const t = tplCfg().items.find((x) => x.id === s.draft.tplId); const who = s.draft.ws[Number(data.slice(5))];
      if (!t || !who) return true;
      if (t.amount) { await quickSave(chatId, emp, tplDraft(t, t.amount, who.name, who.id)); return true; }
      await askTplAmount(chatId, t, { who: who.name, whoId: who.id });
      return true;
    }
    if (data.startsWith("cb:a:") && s?.step === "tplamt") {
      const t = tplCfg().items.find((x) => x.id === s.draft.tplId); const a = parseAmount(data.slice(5));
      if (t && a) await quickSave(chatId, emp, tplDraft(t, a, s.draft.who, s.draft.whoId));
      return true;
    }
    if (data.startsWith("cb:pd:") && s?.step === "pin") {
      const h = s.draft.hits[Number(data.slice(6))]; if (!h) return true;
      setSess(chatId, { step: "payamt", draft: { hit: h } });
      await say(chatId, `${esc(h.customer)} — qancha oldingiz?`, [[btn(`To'liq ${fmt(h.due)}`, "cb:pf"), btn("Boshqa summa", "cb:pa")]]);
      return true;
    }
    if (data === "cb:pf" && s?.step === "payamt") { const h = s.draft.hit; await quickSave(chatId, emp, { kind: "pay", amount: h.due, orderId: h.id, orderNumber: h.orderNumber, customer: h.customer, due: h.due, line: h.line }); return true; }
    if (data === "cb:pa" && s?.step === "payamt") { setSess(chatId, s); await say(chatId, "Summani yozing 👇"); return true; }
    if (data === "cb:sy" || data === "cb:sn") {
      const sg = suggests.get(chatId); suggests.delete(chatId);
      if (!sg) return true;
      if (data === "cb:sn") { const st = state(); st.declined = { ...(st.declined || {}), [`${sg.category}|${sg.subcategory}`]: 1 }; write(KEY_STATE, st); await say(chatId, "Mayli, so'ramayman."); return true; }
      const cfg = tplCfg();
      const t = { id: `t${Date.now().toString(36)}`, emoji: "🔖", name: sg.name, kind: "out", category: sg.category, subcategory: sg.subcategory, amount: sg.amount };
      write(KEY_TPL, cleanTemplates({ items: [...cfg.items, t], confirmOver: cfg.confirmOver }));
      await say(chatId, `✅ Shablon qo'shildi: 🔖 ${esc(t.name)}${t.amount ? ` · ${fmt(t.amount)}` : ""}. «${MENU.out}» tugmasida chiqadi.`);
      return true;
    }
    return false;
  }

  function dayText(lines, date = today()) {
    const parts = lines.map((l) => {
      const d = day(l, date);
      const c = d.count ? `\n✓ sanalgan: ${fmt(d.count.counted)}${d.count.diff ? ` (farq ${sgn(d.count.diff)})` : ""} · ${esc(d.count.createdBy)}` : "";
      return `<b>${NAME[l]}</b>\nErtalab: ${fmt(d.open)}\n+ Kirim: ${fmt(d.in)}\n− Chiqim: ${fmt(d.out)}${d.tr ? `\n± O'tkazma: ${sgn(d.tr)}` : ""}${d.diffs ? `\n± Sanash farqi: ${sgn(d.diffs)}` : ""}${d.pending.length ? `\n+ Fakti kutilayotgan naqd to'lovlar: ${fmt(pendSum(d.pending))} (${d.pending.length} ta)` : ""}\n= Kassada bo'lishi kerak: <b>${fmt(d.expected + pendSum(d.pending))}</b>${c}${d.pending.length ? "\n<i>Sanalsa — bu to'lovlar fakt deb tasdiqlanadi</i>" : ""}`;
    });
    return parts.join("\n\n");
  }
  const countRows = (lines) => lines.map((l) => [btn(`✓ ${NAME[l]} mos`, `cnt:ok:${l}`), btn(`${NAME[l]}: boshqa summa`, `cnt:x:${l}`)]);
  async function sendDaySummary(chatId, emp, title) {
    const ls = linesOf(emp);
    await say(chatId, `🌙 <b>${title}</b>\n\n${dayText(ls)}\n\nSanab, to'g'ri bo'lsa «Mos»ni bosing yoki haqiqiy summani yozing.`, countRows(ls));
  }

  function confirmText(d) {
    if (d.kind === "new") return `<b>Tekshiring:</b>\n👤 Yangi mijoz: <b>${esc(d.name)}</b>${d.tg ? ` · @${esc(d.tg)}` : ""}\n📋 CRM: lid → buyurtma (${NAME[d.line]}, raqam o'zi beriladi)\nBosqich: ${STAGES.find((s) => s[0] === d.stage)?.[1] || ""} · Menejer: ${esc(d.manager)}\nNarx: <b>${fmt(d.price)}</b> · To'landi: <b>${fmt(d.amount)}</b> · Qoldiq: <b>${fmt(d.price - d.amount)}</b>\n💵 ${NAME[d.line]} naqd\n⚠️ Smeta to'ldirilmagan — xizmatlarni keyin ilovada kiritasiz`;
    if (d.kind === "pay") return `💵 ${NAME[d.line]} naqd · Kirim <b>${fmt(d.amount)}</b>\n${esc(d.orderNumber)} · ${esc(d.customer)} — qarz ${fmt(d.due)} → ${fmt(d.due - d.amount)}\nSaqlaymi?`;
    if (d.kind === "income") return `💵 ${NAME[d.line]} naqd · Kirim <b>${fmt(d.amount)}</b> · ${esc(d.note || "Boshqa kirim")}\nSaqlaymi?`;
    return `💵 ${NAME[d.line]} naqd · Chiqim <b>${fmt(d.amount)}</b> · ${esc(d.category)}${d.note ? ` (${esc(d.note)})` : ""}\nSaqlaymi?`;
  }
  async function askConfirm(chatId, s) {
    setSess(chatId, { ...s, step: "confirm" });
    const extra = s.draft.kind === "expense" ? [btn("Turkumni o'zgartirish", "cb:cat")] : [];
    await say(chatId, confirmText(s.draft), [[btn(s.draft.kind === "new" ? "✓ Yaratish va saqlash" : "✓ Saqlash", "cb:ok"), ...extra], [btn("Bekor", "cb:no")]]);
  }
  async function askLine(chatId, emp, s, question) {
    const ls = linesOf(emp);
    if (ls.length === 1) { s.draft.line = ls[0]; return askConfirm(chatId, s); }
    setSess(chatId, { ...s, step: "line" });
    await say(chatId, question, lineRows(emp));
  }

  // Buyurtmalar qidiruvi: raqam, mijoz ismi yoki @telegram
  function findOrders(q, emp) {
    const ls = linesOf(emp);
    const orders = list("uvix:orders").filter((o) => o && !o.deletedAt && ls.includes(o.subcategory === "UVONYX" ? "UVONYX" : "UVIXPRINT"));
    const leads = new Map(list("uvix:leads").filter(Boolean).map((l) => [l.id, l]));
    const due = (o) => Math.max(0, (o.agreementUzs || 0) - (o.payments || []).filter((p) => p && !p.deletedAt).reduce((s, p) => s + (p.amount || 0), 0));
    const qq = q.toLowerCase().replace(/^@/, "").trim();
    const word = qq.split(/\s+/)[0];
    const tgOf = (o) => String(o.customerTelegram || leads.get(o.leadId)?.telegramUsername || "").toLowerCase().replace(/^@/, "");
    return orders
      .map((o) => ({ o, due: due(o) }))
      .filter(({ o, due: d }) => d > 0 && (q.startsWith("@") ? tgOf(o) === qq : word.length >= 2 && (String(o.customer || "").toLowerCase().includes(word) || tgOf(o) === qq)))
      .sort((a, b) => String(b.o.date).localeCompare(String(a.o.date)))
      .slice(0, 5);
  }

  // Kalendarda tanlangan o'tgan kun (10 daqiqa) — bitta yozuvga
  function takeDate(chatId) { const dc = dateCtx.get(chatId); dateCtx.delete(chatId); return dc && Date.now() < dc.until ? { line: dc.line, date: dc.date === today() ? undefined : dc.date } : null; }
  // Belgisiz summa: «1.500.000», «600 000 so'm», «1,5 mln», «450 000 material». Boshqa matn («5000 dona vizitka») — ish jurnaliga qoladi
  function parseBare(text) {
    if (!/^\s*\d/.test(text)) return null;
    const e = parseEntry(`+${String(text).trim()}`);
    return e && e.amount >= 1000 && (!e.note || /^material\p{L}*[.!]?$/iu.test(e.note)) ? { amount: e.amount, material: !!e.note } : null;
  }
  async function startEntry(chatId, emp, e) {
    if (!e.in) {
      const g = guessCategory(e.note, readJson("uvix:categories", null), keywords());
      if (pay.isStaff(g)) { const w = pay.named(e.note), dc = takeDate(chatId); return pay.start(chatId, emp, { amount: e.amount, sub: g.subcategory, note: /^(oylik|avans|bonus)$/i.test(e.note.trim()) ? "" : e.note, ...(w ? { empId: w.id, empName: w.name } : {}), ...(dc ? { date: dc.date, line: dc.line } : {}) }); }
      return quickSave(chatId, emp, { kind: "expense", amount: e.amount, note: e.note, ...g });
    }
    const no = /\b([A-Z0-9]{2,4}-\d{6}-\d{3})\b/i.exec(e.note);
    if (no) {
      const hit = list("uvix:orders").find((o) => o && !o.deletedAt && String(o.orderNumber || "").toUpperCase() === no[1].toUpperCase());
      const line = hit && (hit.subcategory === "UVONYX" ? "UVONYX" : "UVIXPRINT");
      if (!hit || !linesOf(emp).includes(line)) return say(chatId, `${esc(no[1])} — buyurtma topilmadi.`);
      const due = Math.max(0, (hit.agreementUzs || 0) - (hit.payments || []).filter((p) => p && !p.deletedAt).reduce((s, p) => s + (p.amount || 0), 0));
      if (e.amount > due) return say(chatId, `${esc(hit.orderNumber)}: summa qarzdan (${fmt(due)}) ko'p. Qoldiq ${fmt(due)} so'm.`);
      return quickSave(chatId, emp, { kind: "pay", amount: e.amount, orderId: hit.id, orderNumber: hit.orderNumber, customer: hit.customer, due, line });
    }
    if (!e.note) { const dc = takeDate(chatId); return ask.startIncome(chatId, emp, e.amount, dc?.date, dc?.line); }
    const hits = findOrders(e.note, emp);
    const s = { step: "pick", draft: { kind: "pick", amount: e.amount, note: e.note, hits: hits.map((h) => ({ id: h.o.id, orderNumber: h.o.orderNumber, customer: h.o.customer, date: h.o.date, due: h.due, line: h.o.subcategory === "UVONYX" ? "UVONYX" : "UVIXPRINT" })) } };
    setSess(chatId, s);
    const rows = s.draft.hits.map((h, i) => [btn(`${String(h.customer).slice(0, 24)} · ${dayLabel(String(h.date || today())).split(",")[0]} · qoldiq ${fmt(h.due)}`, `cb:o:${i}`)]);
    rows.push([btn("➕ Yangi mijoz + buyurtma", "cb:new")], [btn(`Boshqa kirim («${e.note.slice(0, 20)}»)`, "cb:other")], [btn("Bekor", "cb:no")]);
    await say(chatId, `Kirim <b>${fmt(e.amount)}</b> · «${esc(e.note)}»\n${hits.length ? `Topildi (${hits.length}). Qaysi buyurtmaga?` : "Bunday mijozning ochiq buyurtmasi topilmadi."}`, rows);
  }

  // 190: 💰 «Qolgani qachon?» — qisman to'lovdan keyin
  async function askPromise(chatId, orderId, due) {
    if (String(orderId).length > 48) return;
    await say(chatId, `💰 Qolgani <b>${fmt(due)}</b> qachon beriladi?`, [
      [btn("Ertaga", `cb:pr:${orderId}:1`), btn("3 kunda", `cb:pr:${orderId}:3`), btn("Haftada", `cb:pr:${orderId}:7`)],
      [btn("📅 Sana", `cb:pr:${orderId}:d`), btn("Bilmayman", `cb:pr:${orderId}:0`)],
    ]);
  }
  async function savePromise(chatId, emp, orderId, date) {
    try {
      const p = makePromise(emp, orderId, date, null, "bot");
      return say(chatId, `💰 Yozildi: <b>${dayLabel(date)}</b> · ${esc(p.customer)} — <b>${fmt(p.amount)}</b>\nO'sha kuni ertalab eslataman. Kalendarda 💰 bo'lib turadi.`);
    } catch (e) { return say(chatId, `❌ ${esc(e.message)}`); }
  }
  // «17», «17.12», «17-dekabr» → sana (bugundan oldin bo'lsa — keyingi oy)
  function parseDay(text) {
    const m = /^\s*(\d{1,2})(?:\s*[./\-]\s*(\d{1,2}))?/.exec(String(text || ""));
    if (!m) return null;
    const t = today();
    let y = Number(t.slice(0, 4)), mo = m[2] ? Number(m[2]) : Number(t.slice(5, 7));
    const d = Number(m[1]);
    if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
    let date = `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    if (date < t) { if (m[2]) y++; else { mo++; if (mo > 12) { mo = 1; y++; } } date = `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`; }
    return Number(date.slice(8)) === d && new Date(`${date}T12:00:00Z`).getUTCDate() === d ? date : null;
  }
  async function onCallback(chatId, emp, data, msgId) {
    if (data.startsWith("cb:p:")) return pay.onCallback(chatId, emp, data);
    if (data.startsWith("cb:q:")) return ask.onCallback(chatId, emp, data, msgId);
    if (data.startsWith("cb:pr:")) {
      const parts = data.slice(6).split(":");
      const act = parts.pop(), orderId = parts.join(":");
      if (act === "0") return say(chatId, "Mayli — va'da yozilmadi.");
      if (act === "d") { setSess(chatId, { step: "prdate", draft: { orderId } }); return say(chatId, "Qaysi kuni? Sanani yozing, masalan: <b>17</b> yoki <b>17.12</b>", [[btn("Bekor", "cb:no")]]); }
      return savePromise(chatId, emp, orderId, ins.addDays(today(), Number(act) || 1));
    }
    if (data.startsWith("cb:rp:")) {
      try {
        const { it, tx } = payRecurring(emp, data.slice(6), null, "bot");
        const r = { kind: "exp", id: tx.id, line: it.line, amount: it.amount, at: Date.now(), empId: emp.id };
        recent.set(r.id, r);
        return say(chatId, savedText(r), savedRows(emp, r));
      } catch (e) { return say(chatId, `❌ Saqlanmadi: ${esc(e.message)}`); }
    }
    if (data === "cb:rl") return say(chatId, "Mayli, keyinroq. Kalendarda 📌 bo'lib turadi.");
    if (data.startsWith("cnt:")) {
      const [, act, line] = data.split(":");
      if (!linesOf(emp).includes(line)) return;
      if (act === "ok") { const dd = day(line); const r = recordCount({ line, counted: dd.expected + pendSum(dd.pending), user: emp, via: "bot", confirm: "all" }); return say(chatId, `✅ ${NAME[line]} naqd: <b>${fmt(r.counted)}</b> — mos, tasdiqlandi.`); }
      setSess(chatId, { step: "count", draft: { line } });
      return say(chatId, `${NAME[line]}: kassada qancha naqd bor? Summani yozing 👇`, [[btn("Bekor", "cb:no")]]);
    }
    if (await onLinkCb(chatId, emp, data)) return;
    if (await onQuick(chatId, emp, data)) return;
    const s = sess(chatId);
    if (data === "cb:no") { sessions.delete(chatId); return say(chatId, "Bekor qilindi — hech narsa yozilmadi."); }
    if (data === "cb:skip") { sessions.delete(chatId); return say(chatId, "Mayli, sababsiz qoldi."); }
    if (!s) return say(chatId, "Bu so'rov eskirgan. Qaytadan yozing, masalan: <b>+500 000 Aziz</b>");
    const d = s.draft;
    if (data.startsWith("cb:o:") && s.step === "pick") {
      const h = d.hits[Number(data.slice(5))];
      if (!h) return;
      if (d.amount > h.due) return say(chatId, `${esc(h.orderNumber)}: summa qarzdan (${fmt(h.due)}) ko'p.`);
      return quickSave(chatId, emp, { kind: "pay", amount: d.amount, orderId: h.id, orderNumber: h.orderNumber, customer: h.customer, due: h.due, line: h.line });
    }
    if (data === "cb:other" && s.step === "pick") return quickSave(chatId, emp, { kind: "income", amount: d.amount, note: d.note });
    if (data === "cb:new" && s.step === "pick") {
      const tg = (/@([A-Za-z0-9_]{4,32})/.exec(d.note) || [])[1] || "";
      const name = d.note.replace(/@[A-Za-z0-9_]{4,32}/, "").trim() || tg;
      setSess(chatId, { step: "price", draft: { kind: "new", amount: d.amount, name, tg } });
      return say(chatId, `Umumiy kelishilgan narx qancha? Summani yozing 👇\nTo'lov avans bo'lsa, to'liq narxni yozing.`, [[btn(`To'lov = narx (${fmt(d.amount)})`, "cb:pe")], [btn("Bekor", "cb:no")]]);
    }
    if (data === "cb:pe" && s.step === "price") { d.price = d.amount; return askStage(chatId, s); }
    if (data.startsWith("cb:st:") && s.step === "stage") {
      d.stage = data.slice(6);
      const mg = activeEmps().filter((e) => ["admin", "manager", "operator"].includes(e.role)).sort((a, b) => (a.id === emp.id ? -1 : b.id === emp.id ? 1 : 0)).slice(0, 8);
      d.mgrs = mg.map((e) => e.name);
      setSess(chatId, { step: "manager", draft: d });
      return say(chatId, "Menejer kim?", [...mg.map((e, i) => [btn(e.id === emp.id ? `👤 Men (${e.name})` : e.name, `cb:mg:${i}`)]), [btn("Bekor", "cb:no")]]);
    }
    if (data.startsWith("cb:mg:") && s.step === "manager") { d.manager = d.mgrs[Number(data.slice(6))] || emp.name; return askLine(chatId, emp, { draft: d }, "Qaysi kassa (yo'nalish)?"); }
    if (data.startsWith("cb:l:") && s.step === "line") { const l = data.slice(5); if (!linesOf(emp).includes(l)) return; d.line = l; return askConfirm(chatId, { draft: d }); }
    if (data === "cb:cat" && s.step === "confirm" && d.kind === "expense") {
      const cats = readJson("uvix:categories", null);
      const names = cats && typeof cats === "object" && !Array.isArray(cats) ? Object.keys(cats).filter((c) => c !== "Shaxsiy") : ["Material", "Kraska", "Logistika", "Ijara", "Kommunal", "Xodimlar", "Marketing", "Ta'mirlash", "Boshqa"];
      d.catNames = names.slice(0, 16);
      setSess(chatId, { step: "cat", draft: d });
      const rows = []; for (let i = 0; i < d.catNames.length; i += 2) rows.push(d.catNames.slice(i, i + 2).map((c, j) => btn(c, `cb:c:${i + j}`)));
      return say(chatId, "Turkumni tanlang:", rows);
    }
    if (data.startsWith("cb:c:") && s.step === "cat") {
      const c = d.catNames[Number(data.slice(5))]; if (!c) return;
      const cats = readJson("uvix:categories", null);
      const subs = cats && Array.isArray(cats[c]) ? cats[c] : [];
      d.category = c; d.subcategory = subs.find((x) => /^Boshqa/i.test(x)) || subs[0] || c;
      return askConfirm(chatId, { draft: d });
    }
    if (data === "cb:ok" && s.step === "confirm") {
      sessions.delete(chatId);
      try {
        if (d.kind === "pay") {
          mustOpen(emp, d.date);
          const r = quotes.payOrderCash(d.orderId, d.amount, emp, "Kassa boti", d.date);
          if (d.date) reconcile(d.line, d.date);
          await say(chatId, `✅ Yozildi · ${NAME[d.line]} naqd · Kirim <b>${fmt(d.amount)}</b>\n${esc(r.order.orderNumber)} · ${esc(r.order.customer)} — qarz qoldi ${fmt(r.due)}\nKassada bo'lishi kerak: <b>${fmt(day(d.line).expected)}</b>`);
          if (r.due > 0) await askPromise(chatId, r.order.id, r.due);
          return ask.askHas(chatId, emp, r.order.id);
        }
        if (d.kind === "new") {
          const r = quotes.createBareOrder({ customer: d.name, telegramUsername: d.tg, price: d.price, paid: d.amount, stage: d.stage, manager: d.manager, line: d.line, user: emp, comment: "Kassa boti" });
          await say(chatId, `✅ Tayyor!\n• CRM'da mijoz va lid ochildi: <b>${esc(r.order.customer)}</b>\n• Buyurtma <b>${esc(r.order.orderNumber)}</b> yaratildi\n• ${NAME[d.line]} naqdga kirim <b>${fmt(d.amount)}</b>\nKassada bo'lishi kerak: <b>${fmt(day(d.line).expected)}</b>\n\n📝 Smetani ilovada to'ldiring: Buyurtmalar → ${esc(r.order.orderNumber)} → Tahrirlash.`);
          if (d.amount > 0) await ask.askHas(chatId, emp, r.order.id);
          return afterNewCustomer(chatId, emp, r.lead, d);
        }
        if (d.kind === "income") { recordIncome({ line: d.line, amount: d.amount, note: d.note, user: emp, date: d.date }); if (d.date) reconcile(d.line, d.date); return say(chatId, `✅ Yozildi · ${NAME[d.line]} naqd · Kirim <b>${fmt(d.amount)}</b>\nKassada bo'lishi kerak: <b>${fmt(day(d.line).expected)}</b>`); }
        if (d.kind === "expense") { const tx = recordExpense({ line: d.line, amount: d.amount, note: d.note, category: d.category, subcategory: d.subcategory, user: emp, date: d.date, employeeId: d.employeeId }); if (d.date) reconcile(d.line, d.date); await say(chatId, `✅ Yozildi · ${NAME[d.line]} naqd · Chiqim <b>${fmt(d.amount)}</b> · ${esc(d.category)}${pay.afterText(chatId, emp, d)}\nKassada bo'lishi kerak: <b>${fmt(day(d.line).expected)}</b>`); return askMaterial(chatId, emp, tx.id); }
      } catch (err) { return say(chatId, `❌ Saqlanmadi: ${esc(err.message)}`); }
    }
  }
  // ---- 184: yangi mijozni Telegram chatiga bog'lash ----
  const chatRow = (c) => btn(`${String(c.name).slice(0, 22)} · ${c.lastDate ? localNow(new Date(c.lastDate)).hm : ""}${c.lastText ? ` · ${c.lastText.slice(0, 18)}` : ""}`, "");
  async function afterNewCustomer(chatId, emp, lead, d) {
    if (!chatLink || !lead) return;
    const lines = [d.line];
    if (d.tg) {
      const r = await chatLink.linkByUsername(lead.id, d.tg, emp, lines).catch(() => ({ pending: true }));
      if (r.linked) { linkUndo.set(chatId, { leadId: lead.id, at: Date.now() }); return say(chatId, `🔗 <b>Telegram chatiga bog'landi</b> (@${esc(d.tg)})`, [[btn("↩ Bekor", "cb:lu")]]); }
      return say(chatId, `⏳ @${esc(d.tg)} hali siz bilan yozishmagan — birinchi yozganda chatiga o'zi bog'lanadi.`);
    }
    return askChat(chatId, lead, lines);
  }
  async function askChat(chatId, lead, lines) {
    const { byName, recent } = chatLink.candidates({ name: lead.customer, lines });
    const opts = [...byName, ...recent];
    setSess(chatId, { step: "link", draft: { leadId: lead.id, lines, opts: opts.map((c) => c.chatId) } });
    const rows = [];
    if (byName.length) rows.push(...byName.map((c) => [{ ...chatRow(c), callback_data: `cb:lk:${opts.indexOf(c)}` }]));
    if (recent.length) rows.push(...recent.map((c) => [{ ...chatRow(c), text: `🕘 ${chatRow(c).text}`, callback_data: `cb:lk:${opts.indexOf(c)}` }]));
    rows.push([btn("📞 Telefon bilan", "cb:lp"), btn("⏭ Keyin bog'layman", "cb:ln")]);
    await say(chatId, `<b>Qaysi Telegram chati?</b> — ${esc(lead.customer)}${byName.length ? "" : "\nIsmi mos chat topilmadi."}${recent.length ? "\n🕘 — so'nggi yozishganlar" : ""}`, rows);
  }
  const linkUndo = new Map(); // chatId → { leadId, at }
  async function onLinkCb(chatId, emp, data) {
    const s = sess(chatId);
    if (data === "cb:lu") {
      const u = linkUndo.get(chatId); linkUndo.delete(chatId);
      if (!u || Date.now() - u.at > UNDO_MS) { await say(chatId, "Endi bot orqali uzib bo'lmaydi — CRM'da mijoz kartasidan «Uzish»."); return true; }
      try { chatLink.unlink(u.leadId, emp); await say(chatId, "↩ Bog'lanish bekor qilindi."); } catch (e) { await say(chatId, `❌ ${esc(e.message)}`); }
      return true;
    }
    if (data === "cb:ln") { sessions.delete(chatId); await say(chatId, "Mayli. Keyin CRM → Chatlar → mijoz chati → «🔗 Mavjud mijozga» orqali bog'laysiz."); return true; }
    if (!s || !["link", "linkphone"].includes(s.step)) return false;
    const d = s.draft;
    if (data.startsWith("cb:lk:")) {
      const cid = d.opts[Number(data.slice(6))]; if (!cid) return true;
      try {
        const { lead } = chatLink.link(d.leadId, cid, emp, { phone: d.phone });
        sessions.delete(chatId); linkUndo.set(chatId, { leadId: d.leadId, at: Date.now() });
        const nm = (readJson("uvix:telegramContacts", {}) || {})[cid]?.name || cid;
        await say(chatId, `🔗 <b>${esc(lead.customer)}</b> ↔ Telegram «${esc(nm)}» bog'landi.\nChatlar bo'limida endi buyurtmasi bilan ko'rinadi.`, [[btn("↩ Bekor", "cb:lu")]]);
      } catch (e) { await say(chatId, `❌ ${esc(e.message)}`); }
      return true;
    }
    if (data === "cb:lp") { setSess(chatId, { step: "linkphone", draft: d }); await say(chatId, "Mijoz telefonini yozing 👇\nmasalan: 90 123 45 67"); return true; }
    return false;
  }
  async function onLinkPhone(chatId, emp, s, text) {
    const digits = text.replace(/\D/g, "");
    if (digits.length < 7) { await say(chatId, "Telefon raqamini yozing, masalan: 90 123 45 67"); return; }
    const phone = digits.length === 9 ? `998${digits}` : digits;
    const hit = chatLink.findByPhone(phone, s.draft.lines);
    if (!hit) {
      chatLink.markPending(s.draft.leadId, { phone });
      sessions.delete(chatId);
      await say(chatId, `Bu raqamli chat topilmadi. Raqam mijoz kartasiga yozildi — ⏳ shu raqamdan yozganda chatiga o'zi bog'lanadi.`);
      return;
    }
    setSess(chatId, { step: "link", draft: { ...s.draft, opts: [hit.chatId], phone } });
    await say(chatId, `Topildi: <b>${esc(hit.name)}</b> (+${esc(String(hit.phone).replace(/\D/g, ""))})`, [[btn("🔗 Bog'lash", "cb:lk:0"), btn("Bu emas", "cb:ln")]]);
  }

  // ---- savollar: «Kimdan?», «Izoh?», «Bu qaysi buyurtmaga?» (cash-ask.js) ----
  const baseUrl = () => { const u = typeof webAppUrl === "function" ? webAppUrl() : webAppUrl; return u ? String(u).replace(/\/$/, "") : null; };
  const pay = createCashPay({ list, readJson, write, now, today, btn, say, setSess, sessions, sess, fmt, esc, activeEmps, readEmployees, bot, audit, quickSave, parseAmount });
  const ask = createCashAsk({
    startWage: (chatId, emp, amount) => pay.start(chatId, emp, { amount }),
    list, readJson, write, atomic, now, today, rid, btn, say, editOrSay, setSess, sessions, linesOf, lineFor, fmt, esc, NAME, LINES, lineOfOrder, parseAmount, audit, activeEmps, canCash, dayLabel, touch, reconcile,
    recordIncome, recordExpense, splitCore, unlinkIncome, showSaved, askPromise, parseBare: (t) => parseBare(t),
    startExpense: (chatId, emp, amount, note) => startEntry(chatId, emp, { in: false, amount, note }),
    kassaLine: (line, date) => (date ? `📅 ${dayLabel(date)} sanasiga yozildi` : `Kassada: <b>${fmt(day(line).expected)}</b> (${NAME[line]})`),
    localDate: (iso) => localNow(new Date(iso)).date, localHm: (iso) => localNow(new Date(iso)).hm,
    pickUrl: (id) => (baseUrl() ? `${baseUrl()}/tg/tanlash?ask=${id}` : null),
    clearButtons: (chatId, msgId) => bot.api("editMessageReplyMarkup", { ...dest(chatId), message_id: msgId, reply_markup: { inline_keyboard: [] } }).catch(() => {}),
    expenseBind, chats, ripAreas, avatars, transcribe, chatLink, chatOfEmp, nameScore: chatLink?.nameScore,
  });
  if (quotes?.hooks) quotes.hooks.onPaid = (order, emp, chatId) => ask.askHas(chatId, emp, order.id);
  ask.init();
  const askRoute = (fn) => async (req, res) => {
    const emp = empOfReq(req);
    if (!canCash(emp)) return res.status(403).json({ error: "forbidden", message: "Faqat rahbar va menejer" });
    if (req.method !== "GET" && req.user.ro) return res.status(403).json({ error: "readonly", message: "Ko'rish rejimida saqlab bo'lmaydi" });
    try { res.json(await fn(req, emp)); } catch (e) { if (!e.status) console.error("Kassa boti, tanlash oynasi:", e.message); res.status(e.status || 500).json({ error: "bad_request", message: e.status ? e.message : "Serverda xato" }); }
  };
  app.get("/api/kassa/ask/:id", requireAuth, askRoute((req, emp) => ask.forPick(String(req.params.id), emp)));
  app.post("/api/kassa/ask/:id/pick", requireAuth, askRoute(async (req, emp) => { await ask.doPick(String(req.params.id), emp, req.body?.v); return { ok: true }; }));
  // Mini-ilova (/tg/kassa): shu qoidalar bilan yozadi
  // Oldingi oy hali yopilmagan bo'lsa, shu kassada undan o'tib turgan naqd (rahbarga, ilovaning bosh ekranida)
  const prevOpen = (line) => {
    const tr = list("uvix:transfers"), month = addMonth(ymOf(today()), -1), b = nextMonth1(month), s = pulStart(tr);
    if (closedTill(tr, line) >= b || s >= b) return null;
    const sum = computeKassa(list("uvix:orders"), list("uvix:transactions"), tr, { to: endOf(month) })[line].naqd.bal;
    return sum ? { month, name: monthName(month), sum } : null;
  };
  const cashApp = registerCashApp(app, { requireAuth, atomic, list, readJson, now, today, canBack, backDays: BACK_DAYS, canCash, empOfReq, linesOf, lineFor, NAME, activeEmps, readEmployees: () => readEmployees() || [], monthPay, monthName, day, dayEntries, guessCategory, keywords, recordExpense, dropTx, reconcile, touch, audit, fmt, esc, chatOfEmp, avatars, ask, closedNote, prevOpen,
    localDate: (iso) => localNow(new Date(iso)).date, localHm: (iso) => localNow(new Date(iso)).hm,
    closeMsg: (chatId, msgId, text) => bot.api("editMessageText", { ...dest(chatId), message_id: msgId, text, parse_mode: "HTML" }).catch(() => {}),
    endSession: (chatId, id) => { if (sess(chatId)?.step === "ask" && sess(chatId).draft.id === id) sessions.delete(chatId); } });
  // Kartadan pul chiqdi (card-feed): karta ulangan Telegram egasiga; u xodimga bog'lanmagan bo'lsa — bot ulangan rahbarlarga
  async function onCardOut(item) {
    const admins = activeEmps().filter((e) => e.role === "admin").map((emp) => ({ emp, chatId: chatOfEmp?.(emp.id) })).filter((x) => x.chatId);
    const own = cardChat?.(item.line), mine = own && admins.filter((x) => String(x.chatId) === String(own));
    await ask.onCardOut(item, mine?.length ? mine : admins);
  }

  async function askStage(chatId, s) {
    setSess(chatId, { step: "stage", draft: s.draft });
    await say(chatId, "Buyurtma qaysi bosqichdan boshlansin?", [STAGES.map(([k, l]) => btn(l, `cb:st:${k}`)), [btn("Bekor", "cb:no")]]);
  }

  async function handle(m) {
    const chatId = m.group ? `g:${m.chatId}:${m.threadId || 0}:${m.empId || "x"}` : String(m.chatId || "");
    const isCb = !!m.callback;
    const data = isCb ? String(m.callback.data || "") : "";
    if (isCb && !/^(cb|cnt|cal):/.test(data)) return false;
    const text = !isCb ? String(m.message?.text || "").trim() : "";
    const s = !isCb ? sess(chatId) : null;
    const entry = !isCb ? parseEntry(text) : null;
    const isCmd = /^\/(kassa|menu|kalendar|oylik)\b/i.test(text) || text === MENU.kassa;
    const menu = text === MENU.out ? "out" : text === MENU.in ? "in" : null;
    // Savollarga javob (ism, izoh, telefon, ovoz) va belgisiz summa — faqat kassaga haqi bor xodimga
    if (!isCb && !entry && !isCmd && !menu && !text.startsWith("/")) {
      const e0 = m.empId ? activeEmps().find((e) => e.id === m.empId) : null;
      if (canCash(e0)) {
        if (!s && /^oylik(lar)?$/i.test(text) && e0.role === "admin") { await pay.monthList(chatId, e0, today().slice(0, 7)); return true; }
        if (s?.step === "ask" && (await ask.onText(chatId, e0, s, text, m.message))) return true;
        if (s?.step === "wage" && text && (await pay.onText(chatId, e0, s, text))) return true;
        const bare = !s || ["ask", "pin", "wage"].includes(s.step) ? parseBare(text) : null;
        const wage = !bare && (!s || ["ask", "pin", "wage"].includes(s.step)) ? pay.parseText(text) : null;
        if (wage) {
          if (s?.step === "ask") await ask.leave(chatId, e0, s);
          await ensureMenu(chatId, e0); sessions.delete(chatId);
          await startEntry(chatId, e0, { in: false, amount: wage.amount, note: `${wage.sub.toLowerCase()} ${wage.note}`.trim() }); return true;
        }
        if (bare) {
          await ensureMenu(chatId, e0);
          if (s?.step === "ask") await ask.leave(chatId, e0, s);
          if (bare.material) { sessions.delete(chatId); await startEntry(chatId, e0, { in: false, amount: bare.amount, note: "material" }); }
          else if (s?.step === "pin") { const dc = takeDate(chatId); sessions.delete(chatId); await ask.startIncome(chatId, e0, bare.amount, dc?.date, dc?.line); }
          else await ask.askWhat(chatId, e0, bare.amount);
          return true;
        }
        const card = !s && /^material\p{L}*[.!]?$/iu.test(text) ? ask.lastCard(e0) : null;
        if (card) { card.chatId = chatId; await ask.toMat(card, e0); return true; }
      }
    }
    if (!isCb && !entry && !isCmd && !menu && !(s && ["price", "count", "reason", "tplamt", "payamt", "inamt", "linkphone", "prdate"].includes(s.step))) return false;
    const emp = m.empId ? activeEmps().find((e) => e.id === m.empId) : null;
    if (isCb) {
      bot.api("answerCallbackQuery", { callback_query_id: m.callback.id }).catch(() => {});
      const msg = m.callback.message;
      // kalendar tugmalari — xabar o'rnida yangilanadi (tugmalar olib tashlanmaydi)
      if (msg?.message_id && !data.startsWith("cal:") && !data.startsWith("cb:q:t:") && (!m.group || canCash(emp))) bot.api("editMessageReplyMarkup", { ...dest(chatId), message_id: msg.message_id, reply_markup: { inline_keyboard: [] } }).catch(() => {});
    }
    if (!canCash(emp)) {
      if (m.group) return true; // guruhda — begona yozuvga javob bermaymiz (guruhni to'ldirmaslik uchun)
      if (isCmd || entry || isCb || menu) {
        const ROLE = { manager: "menejer", operator: "operator", designer: "dizayner", printer: "pechatchi", installer: "montajchi" };
        const all = m.empId ? (readEmployees() || []).find((e) => e.id === m.empId) : null;
        await say(chatId, !m.empId
          ? "Bu Telegram akkaunt UVIX'dagi hech bir xodimga ulanmagan.\n\nUlash: UVIX ilovasida <b>Sozlamalar → Bildirishnomalar → «Telegram'ni ulash»</b> → ochilgan botda <b>Start</b> (shu akkauntdan)."
          : !emp ? `Ulangan xodim (${esc(all?.name || m.empId)}) faol emas yoki o'chirilgan.`
          : `Siz <b>${esc(emp.name)}</b> (${ROLE[emp.role] || emp.role}) sifatida ulangansiz — kassa yozuvlari faqat rahbar va katta menejer uchun.`);
      }
      return isCmd || !!entry || isCb || !!menu;
    }
    await ensureMenu(chatId, emp);
    if (isCb && data.startsWith("cal:")) { await onCal(chatId, emp, data, m.callback.message?.message_id); return true; }
    if (isCb) { await onCallback(chatId, emp, data, m.callback.message?.message_id); return true; }
    if (/^\/menu\b/i.test(text)) { sessions.delete(chatId); await sendMenu(chatId, `Tugmalar: <b>${MENU.out} · ${MENU.in} · ${MENU.kassa}</b>`); return true; }
    if (/^\/oylik\b/i.test(text)) { sessions.delete(chatId); await pay.monthList(chatId, emp, today().slice(0, 7)); return true; }
    if (menu === "out") { await showOut(chatId); return true; }
    if (menu === "in") { await showIn(chatId, emp); return true; }
    if (s && s.step === "prdate" && !entry) {
      const date = parseDay(text);
      if (!date) { await say(chatId, "Sanani tushunmadim. Masalan: <b>17</b> yoki <b>17.12</b>"); return true; }
      sessions.delete(chatId);
      await savePromise(chatId, emp, s.draft.orderId, date); return true;
    }
    if (s && s.step === "linkphone" && !entry) { await onLinkPhone(chatId, emp, s, text); return true; }
    if (s && s.step === "tplamt" && !entry) {
      const v = parseAmount(text); const t = tplCfg().items.find((x) => x.id === s.draft.tplId);
      if (!v || !t) { await say(chatId, "Faqat summa yozing, masalan: 45 000"); return true; }
      await quickSave(chatId, emp, tplDraft(t, v, s.draft.who, s.draft.whoId)); return true;
    }
    if (s && s.step === "payamt" && !entry) {
      const v = parseAmount(text); const h = s.draft.hit;
      if (!v) { await say(chatId, "Faqat summa yozing, masalan: 500 000"); return true; }
      if (v > h.due) { await say(chatId, `Summa qarzdan (${fmt(h.due)}) ko'p. Qaytadan yozing 👇`); return true; }
      await quickSave(chatId, emp, { kind: "pay", amount: v, orderId: h.id, orderNumber: h.orderNumber, customer: h.customer, due: h.due, line: h.line }); return true;
    }
    if (s && s.step === "inamt" && !entry) {
      const m2 = /^\s*(\d[\d\s]*(?:[.,]\d+)?)\s*(k|ming|mln)?\b\s*(.*)$/i.exec(text);
      const e2 = m2 && parseEntry(`+${m2[1]}${m2[2] ? ` ${m2[2]}` : ""}`);
      if (!e2) { await say(chatId, "Summa va izoh yozing, masalan: 300 000 sherikdan"); return true; }
      await quickSave(chatId, emp, { kind: "income", amount: e2.amount, note: (m2[3] || "").trim().slice(0, 200) }); return true;
    }
    if (/^\/kalendar\b/i.test(text)) {
      sessions.delete(chatId);
      ensureAppMenu(chatId);
      if (!appUrl()) await say(chatId, "Mini-ilova hali sozlanmagan.");
      else if (String(chatId).startsWith("g:")) await say(chatId, "📅 Mini-kalendar bot bilan <b>shaxsiy chatda</b> ochiladi: botni oching va /kalendar yozing (yoki «UVIX kassa» tugmasi).");
      else await say(chatId, "📅 Naqd kalendar — kirim, chiqim, sanash, yozuv qo'shish:", appRow(chatId, "kalendar"));
      return true;
    }
    if (isCmd) { sessions.delete(chatId); ensureAppMenu(chatId); const v = kassaView(emp, lineFor(emp)); await say(chatId, v.text, [...appRow(chatId), ...v.rows]); return true; }
    if (s && s.step === "price" && !entry) {
      const v = parseAmount(text);
      if (!v) { await say(chatId, "Faqat summa yozing, masalan: 3 000 000"); return true; }
      if (v < s.draft.amount) { await say(chatId, `Narx to'lovdan (${fmt(s.draft.amount)}) kam bo'lmasin. Qaytadan yozing 👇`); return true; }
      s.draft.price = v; await askStage(chatId, s); return true;
    }
    if (s && s.step === "count" && !entry) {
      const v = parseAmount(text);
      if (!v && !/^0+$/.test(text.replace(/\s/g, ""))) { await say(chatId, "Faqat summa yozing, masalan: 3 400 000"); return true; }
      const r = recordCount({ line: s.draft.line, counted: v, user: emp, via: "bot", confirm: "all" });
      if (r.diff) { setSess(chatId, { step: "reason", draft: { id: r.id } }); await say(chatId, `Yozildi ✅ ${NAME[r.line]} naqd: <b>${fmt(r.counted)}</b>\nFarq <b>${sgn(r.diff)}</b> — «Hisobsiz farq» bo'lib yozildi.\nSabab yozasizmi? (ixtiyoriy)`, [[btn("O'tkazib yuborish", "cb:skip")]]); }
      else { sessions.delete(chatId); await say(chatId, `Yozildi ✅ ${NAME[r.line]} naqd: <b>${fmt(r.counted)}</b> — mos.`); }
      return true;
    }
    if (s && s.step === "reason" && !entry) { setCountNote(s.draft.id, text); sessions.delete(chatId); await say(chatId, "Sabab yozildi ✅"); return true; }
    if (s?.step === "ask") await ask.leave(chatId, emp, s);
    sessions.delete(chatId);
    await startEntry(chatId, emp, entry);
    return true;
  }
  bot?.onMessage?.((m) => handle(m), true);
  bot?.onGroupMessage?.((m) => handle(m));

  // ---- kechki eslatma ----
  async function eveningTick() {
    const st = readJson("uvix:settings", {}) || {};
    if (st.cashCountOn === false) return false;
    const time = /^\d{2}:\d{2}$/.test(st.cashCountTime || "") ? st.cashCountTime : "20:00";
    const { date, hm } = localNow(now());
    if (hm < time) return false;
    const sent = readJson("uvix:cashCountSent", {}) || {};
    if (sent.date === date) return false;
    write("uvix:cashCountSent", { date, at: now().toISOString() });
    for (const e of activeEmps().filter(canCash)) {
      if (!bot?.isLinked?.(e.id)) continue;
      const ls = linesOf(e);
      await bot.sendToEmployee(e.id, `🌙 <b>Kechki naqd sanash · ${date.split("-").reverse().join(".")}</b>\n\n${dayText(ls, date)}\n\nSanab, to'g'ri bo'lsa «Mos»ni bosing yoki haqiqiy summani yozing.`, { reply_markup: { inline_keyboard: countRows(ls) } }).catch(() => false);
    }
    return true;
  }
  // Kechki sanash vaqtida, alohida xabar: kimdanligi yoki buyurtmasi ochiq qolganlar. Hammasi joyida bo'lsa — jim
  async function askTick() {
    const st = readJson("uvix:settings", {}) || {};
    const time = /^\d{2}:\d{2}$/.test(st.cashCountTime || "") ? st.cashCountTime : "20:00";
    const { date, hm } = localNow(now());
    if (hm < time || (readJson("uvix:cashAskSent", {}) || {}).date === date) return false;
    write("uvix:cashAskSent", { date, at: now().toISOString() });
    for (const e of activeEmps().filter((x) => x.role === "admin")) { // o'zidan o'zi faqat rahbarga boradi, xodimlarga emas
      if (!bot?.isLinked?.(e.id)) continue;
      const v = ask.eveningText(e, chatOfEmp?.(e.id) || "");
      if (v) await Promise.resolve(bot.sendToEmployee(e.id, v.text, { reply_markup: { inline_keyboard: v.rows } })).catch(() => false);
      const w = pay.monthEnd(e, date);
      if (w) await Promise.resolve(bot.sendToEmployee(e.id, w.text, { reply_markup: { inline_keyboard: w.rows } })).catch(() => false);
    }
    return true;
  }
  // ---- 190: ertalabki eslatma — bugungi 💰 va'dalar va 📌 doimiy xarajatlar ----
  function morningText(emp, date) {
    const ls = linesOf(emp);
    const orders = list("uvix:orders");
    const byOrder = new Map(orders.filter(Boolean).map((o) => [o.id, o]));
    const ps = promList().filter((p) => ls.includes(p.line)).map((p) => ({ p, st: ins.promiseStatus(p, byOrder.get(p.orderId), date) }));
    const todayP = ps.filter((x) => x.st === "open" && x.p.date === date).map((x) => x.p);
    const late = ps.filter((x) => x.st === "late");
    const txs = list("uvix:transactions");
    const lOf = lineOfTx(orderLines(orders));
    const pins = recCfg().items.filter((it) => !it.deletedAt && ls.includes(it.line)).filter((it) => { const st = ins.recurringStatus(it, txs, ymOf(date), date, lOf); return !st.paid && st.due === date; });
    if (!todayP.length && !late.length && !pins.length) return null;
    const leads = new Map(list("uvix:leads").filter(Boolean).map((l) => [l.id, l]));
    const phone = (p) => { const o = byOrder.get(p.orderId); const ph = o?.phone || leads.get(o?.leadId)?.phone || ""; return ph ? ` · ${esc(ph)}` : ""; };
    let text = `☀️ <b>Bugun · ${dayLabel(date)}</b>`;
    if (todayP.length) text += `\n\n💰 <b>Va'dalar</b>\n${todayP.map((p) => `• ${esc(p.customer)} — <b>${fmt(p.amount)}</b> (${esc(p.orderNumber)})${phone(p)}`).join("\n")}`;
    if (late.length) text += `\n\n⏰ Muddati o'tgan va'dalar: <b>${late.length}</b> ta — ${late.slice(0, 3).map((x) => esc(x.p.customer)).join(", ")}${late.length > 3 ? "…" : ""}`;
    if (pins.length) text += `\n\n📌 <b>Bugun to'lanadi</b>\n${pins.map((it) => `• ${esc(it.name)} — <b>${fmt(it.amount)}</b> · ${NAME[it.line]} naqd`).join("\n")}`;
    const rows = pins.slice(0, 4).map((it) => [btn(`✓ ${String(it.name).slice(0, 24)} to'landi`, `cb:rp:${it.id}`), btn("Keyinroq", "cb:rl")]);
    return { text, rows };
  }
  async function morningTick() {
    const st = readJson("uvix:settings", {}) || {};
    if (st.cashMorningOn === false) return false;
    const time = /^\d{2}:\d{2}$/.test(st.cashMorningTime || "") ? st.cashMorningTime : "09:00";
    const { date, hm } = localNow(now());
    if (hm < time) return false;
    const sent = readJson("uvix:cashMorningSent", {}) || {};
    if (sent.date === date) return false;
    write("uvix:cashMorningSent", { date, at: now().toISOString() });
    for (const e of activeEmps().filter(canCash)) {
      if (!bot?.isLinked?.(e.id)) continue;
      const v = morningText(e, date);
      if (v) await bot.sendToEmployee(e.id, v.text, v.rows.length ? { reply_markup: { inline_keyboard: v.rows } } : undefined);
    }
    return true;
  }
  if (startScheduler) {
    const t = setInterval(() => {
      eveningTick().catch((e) => console.error("Kechki sanash:", e.message));
      askTick().catch((e) => console.error("Ochiq qolganlar eslatmasi:", e.message));
      morningTick().catch((e) => console.error("Ertalabki eslatma:", e.message));
    }, 30 * 1000);
    t.unref?.();
  }

  return { handle, eveningTick, askTick, onCardOut, onLeadLinked: ask.onLeadLinked, onUnknownChat: ask.onUnknownChat, morningTick, morningText, checkRepeat, makePromise, recordCount, day, splitIncome, _sessions: sessions };
};
module.exports.parseEntry = parseEntry;
module.exports.parseAmount = parseAmount;
module.exports.guessCategory = guessCategory;
module.exports.cleanKeywords = cleanKeywords;
