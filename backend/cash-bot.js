// cash-bot.js — Kassalar (166): naqd kassani UVIX botidan yuritish va kechki sanash.
//
//  Botga yozish (faqat rahbar va katta menejer, Telegram'i UVIX'ga ulangan bo'lsa):
//    «+1 200 000 UV-261209-002»  — buyurtmaga naqd to'lov
//    «+1 200 000 Aziz» / «+1 200 000 @aziz» — mijoz qidiriladi: ochiq buyurtmasiga to'lov yoki
//                                  «➕ Yangi mijoz + buyurtma» (narx → bosqich → menejer → kassa → tasdiq)
//    «+300 000» / «+300 000 izoh» — buyurtmasiz kirim («Boshqa kirim»)
//    «-180 000 taksi»            — rasxod (turkum so'zdan taxmin qilinadi, o'zgartirsa bo'ladi)
//    /kassa                      — bugungi naqd hisobi va sanash tugmalari
//  Hech narsa tugma bilan tasdiqlanmaguncha saqlanmaydi; bot summani o'zi o'ylab topmaydi (faqat yozilgan raqam).
//  Kechki sanash: har kuni settings.cashCountTime (standart 20:00, Toshkent) — «✓ Mos» yoki haqiqiy summa;
//  farq uvix:transfers'ga { kind: "count", diff } bo'lib yoziladi («Hisobsiz farq»). Ilovadagi «Sanash» ham shu yerga.
const crypto = require("crypto");
const { LINES, cashDay, confirmPays } = require("./cash-calc");

const TZ = "Asia/Tashkent";
const NAME = { UVIXPRINT: "UVIX", UVONYX: "ONYX" };
const STAGES = [["design", "🎨 Dizayn"], ["printing", "🖨 Pechat"], ["ready", "✅ Tayyor"]];
const SESSION_TTL = 30 * 60 * 1000;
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
function guessCategory(note, cats) {
  const has = (c) => !cats || typeof cats !== "object" || Array.isArray(cats) || Object.prototype.hasOwnProperty.call(cats, c);
  for (const [re, c, s] of CAT_RULES) if (re.test(note || "") && has(c)) return { category: c, subcategory: s };
  return { category: "Boshqa", subcategory: "Boshqa" };
}
// «+1 200 000 izoh», «-45 000 taksi», «+500k Aziz», «+1.5 mln»
function parseEntry(text) {
  const m = /^\s*([+\-−–])\s*(\d[\d\s]*(?:[.,]\d+)?)\s*(k|ming|mln|million)?\b\s*(.*)$/is.exec(String(text || ""));
  if (!m) return null;
  let n = Number(m[2].replace(/\s/g, "").replace(",", "."));
  const mult = /^k|ming/i.test(m[3] || "") ? 1000 : /^mln|million/i.test(m[3] || "") ? 1e6 : 1;
  n = Math.round(n * mult);
  if (!(n > 0) || n > 10_000_000_000) return null;
  return { in: m[1] === "+", amount: n, note: m[4].trim().slice(0, 200) };
}
const parseAmount = (text) => { const d = String(text || "").replace(/[^\d]/g, ""); const n = Number(d); return d && n > 0 && n <= 10_000_000_000 ? n : 0; };
function localNow(d = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(d).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, hm: `${p.hour}:${p.minute}` };
}

module.exports = function registerCashBot(app, { getStmt, upsertStmt, readEmployees, requireAuth, bot, quotes, now = () => new Date(), onExpensesWritten = () => {}, startScheduler = true }) {
  const readJson = (k, fb) => { try { const r = getStmt.get(k); return r ? JSON.parse(r.value) : fb; } catch { return fb; } };
  const write = (k, v) => { const s = JSON.stringify(v); upsertStmt.run(k, s); return s; };
  const list = (k) => { const v = readJson(k, []); return Array.isArray(v) ? v : []; };
  const today = () => localNow(now()).date;
  const audit = (who, what) => { const a = list("uvix:audit"); a.unshift({ id: rid(), who, what, when: now().toISOString() }); write("uvix:audit", a.slice(0, 500)); };

  const activeEmps = () => (readEmployees() || []).filter((e) => e && !e.deletedAt && e.active !== false);
  const canCash = (e) => !!e && (e.role === "admin" || e.role === "manager");
  const linesOf = (e) => (e?.role === "admin" || !LINES.includes(e?.line) ? LINES : [e.line]);
  const day = (line, date = today()) => cashDay(list("uvix:orders"), list("uvix:transactions"), list("uvix:transfers"), line, date);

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
    if (chosen.length) {
      const { orders } = confirmPays(list("uvix:orders"), rec.confirmed, { by: "cash", ref: rec.id, at: rec.createdAt, who: user.name });
      write("uvix:orders", orders);
    }
    write("uvix:transfers", [rec, ...list("uvix:transfers")]);
    audit(user.name, `Naqd sanash · ${NAME[line]}: ${fmt(counted)} so'm${rec.diff ? ` (farq ${sgn(rec.diff)} — hisobsiz farq)` : " — mos"}${via === "bot" ? " · bot" : ""}`);
    if (rec.diff) {
      for (const a of activeEmps().filter((e) => e.role === "admin" && e.id !== user.id)) {
        Promise.resolve(bot?.sendToEmployee(a.id, `⚠️ <b>${NAME[line]} naqd</b>: sanashda farq <b>${sgn(rec.diff)}</b> so'm\nKutilgan ${fmt(rec.expected)} · sanaldi ${fmt(counted)} · ${esc(user.name)}`)).catch(() => {});
      }
    }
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
  function recordIncome({ line, amount, note, user }) {
    const rec = { id: rid(), kind: "income", date: today(), to: { line, type: "naqd" }, amount, note: note || "Boshqa kirim", via: "bot", createdBy: user.name, createdAt: now().toISOString() };
    write("uvix:transfers", [rec, ...list("uvix:transfers")]);
    audit(user.name, `Kassa boti: boshqa kirim ${fmt(amount)} so'm naqd · ${NAME[line]}${note ? ` — ${note}` : ""}`);
    return rec;
  }
  function recordExpense({ line, amount, note, category, subcategory, user }) {
    const raw = getStmt.get("uvix:transactions")?.value || "[]";
    const txs = list("uvix:transactions");
    const tx = { id: rid(), type: "chiqim", date: today(), amount, paymentType: "naqd", note: note || "", category, subcategory, line, createdBy: user.name, createdAt: now().toISOString(), source: "bot" };
    const next = write("uvix:transactions", [tx, ...txs]);
    audit(user.name, `Kassa boti: rasxod ${fmt(amount)} so'm naqd · ${NAME[line]} — ${category}${note ? ` (${note})` : ""}`);
    try { onExpensesWritten(raw, next); } catch (e) { console.error("Rasxod xabarnomasi:", e.message); }
    return tx;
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

  // ---- bot ----
  const sessions = new Map(); // chatId → { step, draft, at }
  const sess = (chatId) => { const s = sessions.get(chatId); if (s && Date.now() - s.at > SESSION_TTL) { sessions.delete(chatId); return null; } return s || null; };
  const setSess = (chatId, s) => sessions.set(chatId, { ...s, at: Date.now() });
  const btn = (text, data) => ({ text, callback_data: data });
  async function say(chatId, text, rows) {
    try { await bot.api("sendMessage", { chat_id: chatId, text, parse_mode: "HTML", disable_web_page_preview: true, ...(rows ? { reply_markup: { inline_keyboard: rows } } : {}) }); } catch (e) { console.error("Kassa boti:", e.message); }
  }
  const lineRows = (emp, prefix = "cb:l") => [linesOf(emp).map((l) => btn(`💵 ${NAME[l]} naqd`, `${prefix}:${l}`)), [btn("Bekor", "cb:no")]];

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

  async function startEntry(chatId, emp, e) {
    if (!e.in) {
      const g = guessCategory(e.note, readJson("uvix:categories", null));
      return askLine(chatId, emp, { draft: { kind: "expense", amount: e.amount, note: e.note, ...g } }, `Chiqim <b>${fmt(e.amount)}</b> · ${esc(g.category)}${e.note ? ` (${esc(e.note)})` : ""}\nQaysi kassa?`);
    }
    const no = /\b([A-Z0-9]{2,4}-\d{6}-\d{3})\b/i.exec(e.note);
    if (no) {
      const hit = list("uvix:orders").find((o) => o && !o.deletedAt && String(o.orderNumber || "").toUpperCase() === no[1].toUpperCase());
      const line = hit && (hit.subcategory === "UVONYX" ? "UVONYX" : "UVIXPRINT");
      if (!hit || !linesOf(emp).includes(line)) return say(chatId, `${esc(no[1])} — buyurtma topilmadi.`);
      const due = Math.max(0, (hit.agreementUzs || 0) - (hit.payments || []).filter((p) => p && !p.deletedAt).reduce((s, p) => s + (p.amount || 0), 0));
      if (e.amount > due) return say(chatId, `${esc(hit.orderNumber)}: summa qarzdan (${fmt(due)}) ko'p. Qoldiq ${fmt(due)} so'm.`);
      return askConfirm(chatId, { draft: { kind: "pay", amount: e.amount, orderId: hit.id, orderNumber: hit.orderNumber, customer: hit.customer, due, line } });
    }
    if (!e.note) return askLine(chatId, emp, { draft: { kind: "income", amount: e.amount, note: "" } }, `Kirim <b>${fmt(e.amount)}</b> · Boshqa kirim\nQaysi kassa?`);
    const hits = findOrders(e.note, emp);
    const s = { step: "pick", draft: { kind: "pick", amount: e.amount, note: e.note, hits: hits.map((h) => ({ id: h.o.id, orderNumber: h.o.orderNumber, customer: h.o.customer, due: h.due, line: h.o.subcategory === "UVONYX" ? "UVONYX" : "UVIXPRINT" })) } };
    setSess(chatId, s);
    const rows = s.draft.hits.map((h, i) => [btn(`${h.orderNumber} · ${String(h.customer).slice(0, 22)} · qoldiq ${fmt(h.due)}`, `cb:o:${i}`)]);
    rows.push([btn("➕ Yangi mijoz + buyurtma", "cb:new")], [btn(`Boshqa kirim («${e.note.slice(0, 20)}»)`, "cb:other")], [btn("Bekor", "cb:no")]);
    await say(chatId, `Kirim <b>${fmt(e.amount)}</b> · «${esc(e.note)}»\n${hits.length ? `Topildi (${hits.length}). Qaysi buyurtmaga?` : "Bunday mijozning ochiq buyurtmasi topilmadi."}`, rows);
  }

  async function onCallback(chatId, emp, data) {
    if (data.startsWith("cnt:")) {
      const [, act, line] = data.split(":");
      if (!linesOf(emp).includes(line)) return;
      if (act === "ok") { const dd = day(line); const r = recordCount({ line, counted: dd.expected + pendSum(dd.pending), user: emp, via: "bot", confirm: "all" }); return say(chatId, `✅ ${NAME[line]} naqd: <b>${fmt(r.counted)}</b> — mos, tasdiqlandi.`); }
      setSess(chatId, { step: "count", draft: { line } });
      return say(chatId, `${NAME[line]}: kassada qancha naqd bor? Summani yozing 👇`, [[btn("Bekor", "cb:no")]]);
    }
    const s = sess(chatId);
    if (data === "cb:no") { sessions.delete(chatId); return say(chatId, "Bekor qilindi — hech narsa yozilmadi."); }
    if (data === "cb:skip") { sessions.delete(chatId); return say(chatId, "Mayli, sababsiz qoldi."); }
    if (!s) return say(chatId, "Bu so'rov eskirgan. Qaytadan yozing, masalan: <b>+500 000 Aziz</b>");
    const d = s.draft;
    if (data.startsWith("cb:o:") && s.step === "pick") {
      const h = d.hits[Number(data.slice(5))];
      if (!h) return;
      if (d.amount > h.due) return say(chatId, `${esc(h.orderNumber)}: summa qarzdan (${fmt(h.due)}) ko'p.`);
      return askConfirm(chatId, { draft: { kind: "pay", amount: d.amount, orderId: h.id, orderNumber: h.orderNumber, customer: h.customer, due: h.due, line: h.line } });
    }
    if (data === "cb:other" && s.step === "pick") return askLine(chatId, emp, { draft: { kind: "income", amount: d.amount, note: d.note } }, `Kirim <b>${fmt(d.amount)}</b> · ${esc(d.note)}\nQaysi kassa?`);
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
          const r = quotes.payOrderCash(d.orderId, d.amount, emp, "Kassa boti");
          return say(chatId, `✅ Yozildi · ${NAME[d.line]} naqd · Kirim <b>${fmt(d.amount)}</b>\n${esc(r.order.orderNumber)} · ${esc(r.order.customer)} — qarz qoldi ${fmt(r.due)}\nKassada bo'lishi kerak: <b>${fmt(day(d.line).expected)}</b>`);
        }
        if (d.kind === "new") {
          const r = quotes.createBareOrder({ customer: d.name, telegramUsername: d.tg, price: d.price, paid: d.amount, stage: d.stage, manager: d.manager, line: d.line, user: emp, comment: "Kassa boti" });
          return say(chatId, `✅ Tayyor!\n• CRM'da mijoz va lid ochildi: <b>${esc(r.order.customer)}</b>\n• Buyurtma <b>${esc(r.order.orderNumber)}</b> yaratildi\n• ${NAME[d.line]} naqdga kirim <b>${fmt(d.amount)}</b>\nKassada bo'lishi kerak: <b>${fmt(day(d.line).expected)}</b>\n\n📝 Smetani ilovada to'ldiring: Buyurtmalar → ${esc(r.order.orderNumber)} → Tahrirlash.`);
        }
        if (d.kind === "income") { recordIncome({ line: d.line, amount: d.amount, note: d.note, user: emp }); return say(chatId, `✅ Yozildi · ${NAME[d.line]} naqd · Kirim <b>${fmt(d.amount)}</b>\nKassada bo'lishi kerak: <b>${fmt(day(d.line).expected)}</b>`); }
        if (d.kind === "expense") { recordExpense({ line: d.line, amount: d.amount, note: d.note, category: d.category, subcategory: d.subcategory, user: emp }); return say(chatId, `✅ Yozildi · ${NAME[d.line]} naqd · Chiqim <b>${fmt(d.amount)}</b> · ${esc(d.category)}\nKassada bo'lishi kerak: <b>${fmt(day(d.line).expected)}</b>`); }
      } catch (err) { return say(chatId, `❌ Saqlanmadi: ${esc(err.message)}`); }
    }
  }
  async function askStage(chatId, s) {
    setSess(chatId, { step: "stage", draft: s.draft });
    await say(chatId, "Buyurtma qaysi bosqichdan boshlansin?", [STAGES.map(([k, l]) => btn(l, `cb:st:${k}`)), [btn("Bekor", "cb:no")]]);
  }

  async function handle(m) {
    const chatId = String(m.chatId || "");
    const isCb = !!m.callback;
    const data = isCb ? String(m.callback.data || "") : "";
    if (isCb && !/^(cb|cnt):/.test(data)) return false;
    const text = !isCb ? String(m.message?.text || "").trim() : "";
    const s = !isCb ? sess(chatId) : null;
    const entry = !isCb ? parseEntry(text) : null;
    const isCmd = /^\/kassa\b/i.test(text);
    if (!isCb && !entry && !isCmd && !(s && ["price", "count", "reason"].includes(s.step))) return false;
    const emp = m.empId ? activeEmps().find((e) => e.id === m.empId) : null;
    if (isCb) {
      bot.api("answerCallbackQuery", { callback_query_id: m.callback.id }).catch(() => {});
      const msg = m.callback.message;
      if (msg?.message_id) bot.api("editMessageReplyMarkup", { chat_id: chatId, message_id: msg.message_id, reply_markup: { inline_keyboard: [] } }).catch(() => {});
    }
    if (!canCash(emp)) {
      if (isCmd || entry || isCb) {
        const ROLE = { manager: "menejer", operator: "operator", designer: "dizayner", printer: "pechatchi", installer: "montajchi" };
        const all = m.empId ? (readEmployees() || []).find((e) => e.id === m.empId) : null;
        await say(chatId, !m.empId
          ? "Bu Telegram akkaunt UVIX'dagi hech bir xodimga ulanmagan.\n\nUlash: UVIX ilovasida <b>Sozlamalar → Bildirishnomalar → «Telegram'ni ulash»</b> → ochilgan botda <b>Start</b> (shu akkauntdan)."
          : !emp ? `Ulangan xodim (${esc(all?.name || m.empId)}) faol emas yoki o'chirilgan.`
          : `Siz <b>${esc(emp.name)}</b> (${ROLE[emp.role] || emp.role}) sifatida ulangansiz — kassa yozuvlari faqat rahbar va katta menejer uchun.`);
      }
      return isCmd || !!entry || isCb;
    }
    if (isCb) { await onCallback(chatId, emp, data); return true; }
    if (isCmd) { sessions.delete(chatId); await sendDaySummary(chatId, emp, `Naqd kassa · ${today().split("-").reverse().join(".")}`); return true; }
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
    sessions.delete(chatId);
    await startEntry(chatId, emp, entry);
    return true;
  }
  bot?.onMessage?.((m) => handle(m), true);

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
  if (startScheduler) { const t = setInterval(() => { eveningTick().catch((e) => console.error("Kechki sanash:", e.message)); }, 30 * 1000); t.unref?.(); }

  return { handle, eveningTick, recordCount, day, _sessions: sessions };
};
module.exports.parseEntry = parseEntry;
module.exports.guessCategory = guessCategory;
