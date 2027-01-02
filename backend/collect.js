// collect.js — Buyurtmalar «Mijoz bo'yicha»: mijozga bog'langan, lekin hali buyurtma bo'lmagan fayl va pullar (tasdiqlangan chizma, 31.12.2026).
//   GET  /api/collect        → { clients: [{ chatId, name, username, files, pays }], holds, open } (open — hech kimga bog'lanmagan kirimlar)
//   PUT  /api/collect/hold   { src: "card"|"cash", id, chat: { id, name, username } | null } — pulni buyurtmasiz mijozga bog'lash / yechish
//   POST /api/collect/order  { chatId, customer, title, price, line, leadId?, files: [id], pays: [{ src, id }] } — yig'ilganidan buyurtma ochish
// Belgi (uvix:incomeHold) pulni O'ZGARTIRMAYDI: buyurtma ochilguncha kirim «bog'lanmagan»ligicha qoladi, hech qaysi qarz kamaymaydi.
// Buyurtma ochish — bitta tranzaksiya: buyurtma + to'lovlar + fayllar; biri o'tmasa, hech biri yozilmaydi. Faqat rahbar.
const { liveParts } = require("./card-split");
const KEY = "uvix:incomeHold", MAX_FILES = 300, MAX_PAYS = 40;
const clip = (v, n) => String(v ?? "").trim().slice(0, n);
const day = (iso) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tashkent", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
const naqd = (t) => (t || "naqd") === "naqd";

// Hali buyurtmaga bog'lanmagan kirimlar: { "card:ID" | "cash:ID": { src, id, amount, date, type, card?, line? } }
function openIncomes({ card = [], transfers = [], orders = [] }) {
  const out = new Map(), held = new Set();
  for (const o of orders) if (o && !o.deletedAt) for (const p of o.payments || []) if (p && !p.deletedAt && p.fact?.by === "card") held.add(p.fact.ref);
  for (const t of card) if (t && t.dir === "in" && !t.personal && !t.txId && !held.has(t.id) && (!t.currency || t.currency === "UZS")) {
    const o = t.orderId && orders.find((x) => x && x.id === t.orderId && !x.deletedAt);
    if (o && (!t.paymentId || (o.payments || []).some((p) => p && p.id === t.paymentId && !p.deletedAt))) continue;
    out.set(`card:${t.id}`, { src: "card", id: t.id, amount: Math.round(Number(t.amount) || 0), date: day(t.at), type: "karta", card: t.card || "" });
  }
  for (const r of transfers) if (r && r.kind === "income" && !r.deletedAt && !r.linked && naqd(r.to?.type)) out.set(`cash:${r.id}`, { src: "cash", id: r.id, amount: Math.round(Number(r.amount) || 0), date: r.date, type: "naqd", line: r.to?.line || "UVIXPRINT" });
  return out;
}
// Hech kimga — na buyurtmaga, na mijozga — bog'lanmagan kirimlar (Excel'da alohida ko'rsatiladi). Qisman bo'lingan kartaning qoldig'i ham shu yerda.
function looseIncomes({ card = [], transfers = [], orders = [], holds = {} }) {
  const inc = openIncomes({ card, transfers, orders }), out = [];
  const text = { ...Object.fromEntries(card.filter(Boolean).map((t) => [`card:${t.id}`, t.merchant])), ...Object.fromEntries(transfers.filter(Boolean).map((r) => [`cash:${r.id}`, r.note])) };
  for (const [k, p] of inc) if (!holds[k]?.chatId) out.push({ ...p, text: clip(text[k], 120) });
  for (const t of card) {
    if (!t || t.dir !== "in" || t.personal || t.txId || inc.has(`card:${t.id}`)) continue;
    const base = { src: "card", id: t.id, date: day(t.at), type: "karta", card: t.card || "", text: clip(t.merchant, 120) };
    if (t.currency && t.currency !== "UZS") { if (!t.orderId) out.push({ ...base, amount: 0, cur: t.currency, curAmount: Number(t.amount) || 0 }); continue; }
    if (!t.split?.length) continue;
    const used = liveParts(t.split, orders).reduce((a, s) => a + (Number(s.amount) || 0), 0), rest = Math.round((Number(t.amount) || 0) - used);
    if (rest > 0) out.push({ ...base, amount: rest, part: true });
  }
  return out.sort((a, b) => String(a.date).localeCompare(String(b.date)));
}
// Mijozga bog'langan fayllar: Qayta RIP, brak va namuna buyurtmaga kirmaydi
const looseFiles = (jobs) => jobs.filter((j) => j.link?.kind === "chat" && j.qayta !== true && !j.brak && !j.namuna);

function collect({ jobs = [], holds = {}, incomes }) {
  const by = new Map();
  const at = (id, name, username) => { const k = String(id); if (!by.has(k)) by.set(k, { chatId: k, name: "", username: "", files: [], pays: [] }); const c = by.get(k); c.name ||= name || ""; c.username ||= username || ""; return c; };
  for (const j of looseFiles(jobs)) at(j.link.chatId, j.link.client, j.link.username).files.push({ id: j.id, name: j.name, at: j.at, w: j.w, h: j.h, m2: j.m2, thumb: j.thumb, line: j.line || null });
  for (const [k, h] of Object.entries(holds)) { const p = incomes.get(k); if (p && h?.chatId) at(h.chatId, h.name, h.username).pays.push(p); }
  for (const c of by.values()) { c.files.sort((a, b) => String(a.at).localeCompare(String(b.at))); c.pays.sort((a, b) => String(a.date).localeCompare(String(b.date))); }
  return [...by.values()];
}

module.exports = function registerCollect(app, { atomic, getStmt, upsertStmt, requireAuth, requireAdmin, quotes, rip, splitCard, splitCash }) {
  const read = (k, fb) => { try { const r = getStmt.get(k); return r ? JSON.parse(r.value) ?? fb : fb; } catch { return fb; } };
  const arr = (v) => (Array.isArray(v) ? v : []);
  const holds = () => { const v = read(KEY, {}); return v && typeof v === "object" && !Array.isArray(v) ? v : {}; };
  const incomes = () => openIncomes({ card: arr(read("uvix:cardTx", {}).items), transfers: arr(read("uvix:transfers", [])), orders: arr(read("uvix:orders", [])) });
  const now = () => new Date().toISOString();

  app.get("/api/collect", requireAuth, requireAdmin, (req, res) => {
    const inc = incomes(), all = holds();
    const live = Object.fromEntries(Object.entries(all).filter(([k]) => inc.has(k)));
    res.json({ clients: collect({ jobs: rip.list(), holds: live, incomes: inc }), holds: live, open: looseIncomes({ card: arr(read("uvix:cardTx", {}).items), transfers: arr(read("uvix:transfers", [])), orders: arr(read("uvix:orders", [])), holds: live }) });
  });

  app.put("/api/collect/hold", requireAuth, requireAdmin, atomic.route((req, res) => {
    const b = req.body || {}, key = `${b.src}:${String(b.id || "")}`, all = holds();
    if (b.chat === null) { delete all[key]; upsertStmt.run(KEY, JSON.stringify(all)); return res.json({ ok: true, hold: null }); }
    const chatId = clip(b.chat?.id, 60);
    if (!chatId || !/^[\w:.-]+$/.test(chatId)) return res.status(400).json({ error: "bad_chat", message: "Mijoz chatini tanlang" });
    const inc = incomes();
    if (!inc.has(key)) return res.status(409).json({ error: "not_open", message: "Bu pul topilmadi yoki allaqachon bog'langan. Sahifani yangilang" });
    for (const k of Object.keys(all)) if (!inc.has(k)) delete all[k]; // buyurtmaga o'tgan yoki o'chirilganlar tozalanadi
    all[key] = { chatId, name: clip(b.chat.name, 120), username: clip(b.chat.username, 60).replace(/^@/, ""), by: clip(req.user?.name, 80), at: now() };
    upsertStmt.run(KEY, JSON.stringify(all));
    res.json({ ok: true, hold: all[key] });
  }));

  // Bor amalni shu tranzaksiya ichida chaqirish (javobi ushlab qolinadi)
  const call = (h, req, params, body) => { const r = { code: 200, body: null }, cap = { status(c) { r.code = c; return cap; }, json(d) { r.body = d; return cap; } }; h({ user: req.user, params, body, query: {} }, cap); return r; };
  app.post("/api/collect/order", requireAuth, requireAdmin, atomic.route((req, res) => {
    const b = req.body || {}, bad = (error, message, code = 400) => res.status(code).json({ error, message });
    const chatId = clip(b.chatId, 60), customer = clip(b.customer, 120), title = clip(b.title, 160), price = Math.round(Number(b.price) || 0);
    const files = [...new Set(arr(b.files))], want = arr(b.pays).map((p) => `${p?.src}:${String(p?.id || "")}`);
    if (!chatId || !customer) return bad("bad_client", "Mijoz topilmadi");
    if (!title) return bad("bad_title", "Ish nomini yozing");
    if (!(price > 0)) return bad("bad_price", "Kelishilgan summani yozing");
    if (!["UVIXPRINT", "UVONYX"].includes(b.line)) return bad("bad_line", "UVIX yoki ONYX tanlang");
    if (!files.length && !want.length) return bad("empty", "Kamida bitta fayl yoki pulni belgilang");
    if (files.length > MAX_FILES || want.length > MAX_PAYS || new Set(want).size !== want.length) return bad("too_many", "Belgilanganlar ro'yxati noto'g'ri");
    const mine = collect({ jobs: rip.list(), holds: holds(), incomes: incomes() }).find((c) => c.chatId === chatId);
    const okF = new Set((mine?.files || []).map((f) => f.id)), pays = want.map((k) => (mine?.pays || []).find((p) => `${p.src}:${p.id}` === k));
    if (!files.every((id) => okF.has(id)) || pays.some((p) => !p)) return bad("changed", "Yig'ilganlar o'zgargan. Sahifani yangilang", 409);
    if (pays.some((p) => p.src === "cash" && p.line !== b.line)) return bad("other_line", "Naqd pul boshqa yo'nalish kassasida. Yo'nalishni o'zgartiring yoki belgisini oling");
    const sum = pays.reduce((a, p) => a + p.amount, 0);
    if (sum > price) return bad("over_price", `Belgilangan pul (${sum.toLocaleString("ru-RU")}) summadan ko'p`);
    const user = { id: req.user.id, name: req.user.name || "Rahbar", role: "admin" };
    const date = pays.map((p) => p.date).concat(files.length ? mine.files.filter((f) => files.includes(f.id)).map((f) => String(f.at).slice(0, 10)) : []).sort()[0] || day(now());
    let orderId;
    try { orderId = quotes.openSplitOrder({ customer, title, price, line: b.line, date, user, comment: "Yig'ilganidan", leadId: clip(b.leadId, 60), telegramChatId: chatId, telegramUsername: mine.username, phone: clip(b.phone, 40) }).id; } catch (e) { if (!e.status) throw e; return bad("bad_request", e.message, e.status); }
    for (const p of pays) {
      const parts = [{ orderId, amount: p.amount, chatId }];
      const r = p.src === "card" ? call(splitCard, req, { id: p.id }, { parts }) : call(splitCash, req, {}, { incomeId: p.id, parts });
      if (r.code >= 400) return res.status(r.code).json(r.body);
    }
    const os = arr(read("uvix:orders", [])), o = os.find((x) => x && x.id === orderId);
    if (files.length) rip.setMany(files, { link: { kind: "order", orderId: String(orderId), orderNumber: clip(o.orderNumber, 40), client: clip(o.customer, 120), title: clip(o.title, 120), by: clip(user.name, 80), at: now() } });
    const all = holds();
    for (const k of want) delete all[k];
    upsertStmt.run(KEY, JSON.stringify(all));
    const cards = new Set(pays.filter((p) => p.src === "card").map((p) => p.id));
    res.json({ ok: true, order: o, leads: arr(read("uvix:leads", [])).filter((l) => l && l.id === o.leadId), cardItems: arr(read("uvix:cardTx", {}).items).filter((x) => cards.has(x.id)).map(({ sig, ...x }) => x), transfers: pays.some((p) => p.src === "cash") ? arr(read("uvix:transfers", [])) : null }); // eslint-disable-line no-unused-vars
  }));
};
Object.assign(module.exports, { openIncomes, looseIncomes, collect, KEY });
