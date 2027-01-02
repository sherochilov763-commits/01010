// expense-link.js — chiqimni bitta oynadan: kategoriya + bir yoki bir nechta buyurtma, qolgani «Umumiy» (tasdiqlangan chizma, 30.12.2026).
//   PUT /api/expense-bind { src: "card"|"tx", id, category, subcategory?, chat?, proofUrl?, parts: [{ orderId, amount }] }  — bog'lash yoki o'zgartirish
//   PUT /api/expense-bind { src, id, clear: true } — yechish (karta: rasxodlar chiqindiga, yozuv yana ochiq; yozilgan rasxod: yana bitta, buyurtmasiz)
// Hammasi bitta yozishda: jami har doim asl summaga teng, kassa qoldig'i o'zgarmaydi. Qayta saqlansa shu buyurtmaning rasxodi joyida yangilanadi.
const crypto = require("crypto");
const KEY = "uvix:cardTx", TX = "uvix:transactions", MAX = 40;
const fmt = (n) => Math.round(Number(n) || 0).toLocaleString("ru-RU").replace(/[\s\u00a0\u202f,]/g, " ");
const day = (iso) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tashkent", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
const str = (v, n) => String(v ?? "").trim().slice(0, n);
const lineOf = (o) => (o.subcategory === "UVONYX" ? "UVONYX" : "UVIXPRINT");

module.exports = function registerExpenseLink(app, { atomic, getStmt, upsertStmt, requireAuth, requireAdmin, onExpensesWritten = () => {} }) {
  const read = (k, fb) => { try { const r = getStmt.get(k); return r ? JSON.parse(r.value) : fb; } catch { return fb; } };
  const list = (k) => { const v = read(k, []); return Array.isArray(v) ? v : []; };

  // Yadro: route va kassa boti (cash-ask.js) bitta yo'ldan yozadi
  const handler = (req, res) => {
    const bad = (code, message, status = 400) => res.status(status).json({ error: code, message });
    const b = req.body || {}, who = req.user.name || "", at = new Date().toISOString();
    const rawOld = getStmt.get(TX)?.value || "[]", txs = list(TX), state = b.src === "card" ? read(KEY, null) : null;
    let card = null, base = null, old = [], total = 0;
    if (b.src === "card") {
      card = (Array.isArray(state?.items) ? state.items : []).find((x) => x && x.id === String(b.id || ""));
      if (!card) return bad("not_found", "Yozuv topilmadi", 404);
      if (card.dir !== "out") return bad("not_expense", "Bu chiqim emas");
      if (card.personal || card.orderId) return bad("busy", "Bu yozuv boshqa joyga belgilangan — avval belgini oling", 409);
      if (card.currency && card.currency !== "UZS") return bad("currency", "Faqat so'mdagi chiqim");
      const ids = new Set([card.txId, ...(card.txIds || [])].filter(Boolean));
      old = txs.filter((t) => t && !t.deletedAt && ids.has(t.id));
      total = Math.round(Number(card.amount) || 0);
    } else if (b.src === "tx") {
      base = txs.find((t) => t && t.id === String(b.id || "") && !t.deletedAt && (t.type || "chiqim") === "chiqim");
      if (!base) return bad("not_found", "Rasxod topilmadi", 404);
      old = base.splitGroup ? txs.filter((t) => t && !t.deletedAt && t.splitGroup === base.splitGroup) : [base];
      base = old.reduce((m, t) => (String(t.createdAt || "") < String(m.createdAt || "") ? t : m), old[0]); // guruhda — asl (eng eski) yozuv
      total = old.reduce((a, t) => a + Math.round(Number(t.amount) || 0), 0);
    } else return bad("bad_src", "Noto'g'ri so'rov");

    const orders = list("uvix:orders"), want = [], seen = new Set();
    if (!b.clear) {
      const raw = b.parts;
      if (!Array.isArray(raw) || raw.length > MAX) return bad("bad_parts", `Ko'pi bilan ${MAX} ta buyurtma`);
      for (const [i, p] of raw.entries()) {
        const amount = Math.round(Number(p?.amount) || 0), o = orders.find((x) => x && !x.deletedAt && x.id === String(p?.orderId || ""));
        if (!(amount > 0)) return bad("bad_amount", `${i + 1}-qator: summani kiriting`);
        if (!o) return bad("not_found", `${i + 1}-qator: buyurtma topilmadi`, 404);
        if (seen.has(o.id)) return bad("bad_order", `${i + 1}-qator: buyurtma ikki marta yozilgan`);
        seen.add(o.id); want.push({ o, amount });
      }
      if (!str(b.category, 60)) return bad("no_category", "Kategoriyani tanlang");
    }
    const sum = want.reduce((a, p) => a + p.amount, 0);
    if (sum > total) return bad("over_total", `Taqsimlangan (${fmt(sum)}) chiqimdan (${fmt(total)}) ko'p`);
    if (!(card && b.clear) && total > sum) want.push({ o: null, amount: total - sum });
    // Dollarda yozilgan yoki material miqdori bor rasxod bo'linmaydi — miqdor ikki marta sanalib qolardi
    if (base && want.length > 1 && (base.cur === "usd" || base.usd || base.amountUsd || base.qty || base.quantity)) return bad("no_split", "Bu rasxod dollar yoki miqdor bilan yozilgan — faqat bitta buyurtmaga to'liq bog'lanadi");

    const chat = b.chat && typeof b.chat === "object" ? b.chat : null;
    const common = { category: str(b.category, 60), subcategory: str(b.subcategory, 60), ...(chat?.id ? { telegramChatId: str(chat.id, 60), counterparty: str(chat.name, 120), ...(chat.role ? { counterRole: str(chat.role, 20) } : {}) } : {}),
      ...(chat?.employeeId ? { employeeId: str(chat.employeeId, 60) } : {}), ...(/^\/api\/photos\/[A-Za-z0-9.]+$/.test(String(b.proofUrl || "")) ? { proofUrl: String(b.proofUrl) } : {}) };
    const group = want.length > 1 ? old.find((t) => t.splitGroup)?.splitGroup || crypto.randomUUID() : null;
    const free = [...old], out = [];
    const take = (oid) => { const i = free.findIndex((t) => (t.relatedOrderId || null) === oid); return i < 0 ? null : free.splice(i, 1)[0]; };
    const slots = want.map((w) => ({ w, t: take(w.o?.id || null) }));
    if (base) { // asl yozuv o'chib qolmasin (bot, tahrir tarixi shunga bog'langan)
      const i = free.indexOf(base); if (i >= 0) { const s = slots.find((x) => !x.t) || slots[0]; if (s.t) free.push(s.t); s.t = base; free.splice(i, 1); }
    }
    for (const { w, t } of slots) {
      let x = t;
      if (!x) {
        x = { id: crypto.randomUUID(), createdBy: who, createdAt: at, type: "chiqim" };
        if (card) Object.assign(x, { date: day(card.at), paymentType: "karta", paidFrom: "UVIXPRINT", source: "pul-chat", note: `${card.merchant || card.kind || "Karta"}${card.card ? ` · karta ••${card.card}` : ""}${chat?.name ? ` · ${str(chat.name, 120)}` : ""}` });
        else for (const k of ["date", "paymentType", "paidFrom", "source", "note", "counterparty", "telegramChatId", "counterRole", "employeeId", "proofUrl"]) if (base[k] != null) x[k] = base[k];
        txs.unshift(x);
      } else { x.editedBy = who; x.editedAt = at; }
      if (!b.clear) Object.assign(x, common);
      if (base && !x.paidFrom) x.paidFrom = base.paidFrom || (base.line === "UVONYX" ? "UVONYX" : "UVIXPRINT"); // yo'nalish almashsa ham pul o'z kassasidan chiqqan bo'lib qoladi
      x.amount = w.amount; if (base === x && x.line0 === undefined && !x.relatedOrderId) x.line0 = x.line || "common"; // yechilganda asl yo'nalishi qaytadi
      x.line = w.o ? lineOf(w.o) : base?.line0 || "common";
      if (w.o) x.relatedOrderId = w.o.id; else delete x.relatedOrderId;
      if (group) x.splitGroup = group; else delete x.splitGroup;
      out.push(x);
    }
    for (const t of free) { t.deletedAt = at; t.deletedBy = who; }
    if (card) {
      const nums = want.filter((w) => w.o).map((w) => w.o.orderNumber);
      card.txIds = out.length ? out.map((x) => x.id) : null; card.txId = out[0]?.id || null;
      card.label = out.length ? [common.category, nums.length > 1 ? `${nums.length} ta buyurtma` : nums[0], !nums.length && chat?.name ? str(chat.name, 60) : ""].filter(Boolean).join(" · ") : null;
      card.proofUrl = out.length ? common.proofUrl || null : null;
      card.updatedAt = at; card.updatedBy = who;
      upsertStmt.run(KEY, JSON.stringify(state));
    }
    const next = JSON.stringify(txs);
    upsertStmt.run(TX, next);
    try { onExpensesWritten(rawOld, next); } catch (e) { console.error("Rasxod xabarnomasi:", e.message); }
    const pub = card ? (({ sig, ...x }) => x)(card) : null; // eslint-disable-line no-unused-vars
    res.json({ ok: true, item: pub, transactions: txs, ids: out.map((x) => x.id) });
  };
  app.put("/api/expense-bind", requireAuth, requireAdmin, atomic.route(handler));
  return { bind: atomic.route(handler) };
};
