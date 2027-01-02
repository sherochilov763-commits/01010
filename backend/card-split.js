// card-split.js — kartaga tushgan BITTA kirimni bir nechta buyurtmaga taqsimlash (tasdiqlangan chizma, 2026-12-30).
//   PUT /api/card-tx/:id/split { parts: [{ orderId, amount } | { new: { customer, title, price, line, leadId? }, amount }] }
// Bank yozuvi (summa, sana) o'zgarmaydi. Har ulush — buyurtmaning karta to'lovi (fakt: shu karta xabari).
// Kartada: split: [{ orderId, orderNumber, customer, title, paymentId, amount, prevDate? }]; orderId = birinchi ulush —
// shuning uchun eski yo'llar (bitta buyurtmaga bog'lash, Sverka, taklif) uni bog'langan deb biladi va to'liq summasini qayta yozmaydi.
// Qolgani: amount − ulushlar. Qayta yuborilsa — o'zgarmagan ulush joyida qoladi, qolgani almashtiriladi; [] — hammasi yechiladi.
const { holders, heldMsg } = require("./card-link");
const KEY = "uvix:cardTx", MAX = 40;
const fmt = (n) => Math.round(Number(n) || 0).toLocaleString("ru-RU").replace(/[\s\u00a0\u202f,]/g, " ");
const day = (iso) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tashkent", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
const isKarta = (p) => p.paymentType === "karta";

// Buyurtma yoki undagi to'lov o'chirilgan bo'lsa — ulush ham yo'q
function liveParts(split, orders) {
  return (Array.isArray(split) ? split : []).filter((s) => {
    const o = orders.find((x) => x && x.id === s.orderId);
    return !!o && !o.deletedAt && (o.payments || []).some((p) => p && p.id === s.paymentId && !p.deletedAt);
  });
}

module.exports = function registerCardSplit(app, { atomic, getStmt, upsertStmt, requireAuth, requireAdmin, quotes }) {
  const read = (k, fb) => { try { const r = getStmt.get(k); return r ? JSON.parse(r.value) : fb; } catch { return fb; } };
  const write = (k, v) => upsertStmt.run(k, JSON.stringify(v));
  const orders = () => { const v = read("uvix:orders", []); return Array.isArray(v) ? v : []; };

  function drop(s, user) {
    if (!s.prevDate) return quotes.undoCashPayment(s.orderId, s.paymentId, user);
    // CRM'dagi kutilayotgan to'lov tasdiqlangan edi — o'chmaydi, yana «kutilmoqda» bo'ladi
    const os = orders();
    const p = (os.find((o) => o && o.id === s.orderId)?.payments || []).find((x) => x && x.id === s.paymentId);
    if (p) { delete p.fact; p.date = s.prevDate; write("uvix:orders", os); }
  }
  function put(orderId, amount, it, user) {
    const date = day(it.at), at = new Date().toISOString();
    const fact = { by: "card", ref: it.id, card: it.card || "", at, who: user.name, split: true };
    const os = orders();
    const o = os.find((x) => x && x.id === orderId && !x.deletedAt);
    if (!o) throw Object.assign(new Error("Buyurtma topilmadi"), { status: 404 });
    const pend = (o.payments || []).find((p) => p && !p.deletedAt && !p.fact && isKarta(p) && Math.round(Number(p.amount)) === amount);
    const base = { orderId, orderNumber: o.orderNumber || "", customer: o.customer || "", title: String(o.title || o.materialType || "").slice(0, 80), amount };
    if (pend) {
      const prevDate = pend.date || date;
      pend.fact = fact; pend.date = date;
      write("uvix:orders", os);
      return { ...base, paymentId: pend.id, prevDate };
    }
    const x = quotes.payOrderCash(orderId, amount, user, `Karta${it.card ? ` ••${it.card}` : ""} · taqsimlangan`, date, "split", fact);
    return { ...base, paymentId: x.payment.id };
  }

  const split = (req, res) => {
    const bad = (code, message, status = 400) => res.status(status).json({ error: code, message });
    const user = { id: req.user.id, name: req.user.name || "Rahbar", role: "admin" };
    const state = read(KEY, null);
    const it = (Array.isArray(state?.items) ? state.items : []).find((x) => x && x.id === req.params.id);
    if (!it) return bad("not_found", "Yozuv topilmadi", 404);
    if (it.dir !== "in") return bad("not_income", "Faqat kirim taqsimlanadi");
    if (it.currency && it.currency !== "UZS") return bad("currency", "Faqat so'mdagi kirim taqsimlanadi");
    if (it.txId || it.personal) return bad("busy", "Bu yozuv boshqa joyga belgilangan — avval belgini oling", 409);
    const had = Array.isArray(it.split) && it.split.length;
    // Eski yo'l bilan bitta buyurtmaga bog'langan kirim ham shu yerda o'zgartiriladi / yechiladi
    const one = it.orderId && !had && orders().find((o) => o && o.id === it.orderId && !o.deletedAt);
    const oneP = one && (one.payments || []).find((p) => p && !p.deletedAt && (it.paymentId ? p.id === it.paymentId : p.fact?.ref === it.id));
    if (one && !oneP && !it.paymentId) return bad("linked", `Bu kirim ${one.orderNumber || "buyurtma"}ga eski usulda bog'langan — avval o'sha buyurtmadagi to'lovni tekshiring`, 409);
    const raw = req.body?.parts;
    if (!Array.isArray(raw) || raw.length > MAX) return bad("bad_parts", `Ko'pi bilan ${MAX} ta buyurtma`);
    const total = Math.round(Number(it.amount) || 0);
    const want = [], seen = new Set();
    for (const [i, p] of raw.entries()) {
      const amount = Math.round(Number(p?.amount) || 0);
      if (!(amount > 0)) return bad("bad_amount", `${i + 1}-qator: summani kiriting`);
      if (p.new) {
        const n = p.new, price = Math.round(Number(n.price) || 0);
        const customer = String(n.customer || "").trim().slice(0, 120), title = String(n.title || "").trim().slice(0, 160);
        if (!customer || !title) return bad("bad_new", `${i + 1}-qator: mijoz va ish nomini yozing`);
        if (!["UVIXPRINT", "UVONYX"].includes(n.line)) return bad("bad_new", `${i + 1}-qator: UVIX yoki UVONYX tanlang`);
        if (!(price > 0) || amount > price) return bad("bad_new", `${i + 1}-qator: narx to'lovdan (${fmt(amount)}) kam bo'lmasin`);
        want.push({ amount, open: { customer, title, price, line: n.line, leadId: String(n.leadId || "").slice(0, 60),
          telegramChatId: String(n.telegramChatId || "").slice(0, 40), telegramUsername: String(n.telegramUsername || "").replace(/^@/, "").slice(0, 40), phone: String(n.phone || "").slice(0, 40) }, chatId: String(p.chatId || n.telegramChatId || "").slice(0, 40) });
      } else {
        const orderId = String(p?.orderId || "");
        if (!orderId || seen.has(orderId)) return bad("bad_order", `${i + 1}-qator: buyurtma ${orderId ? "ikki marta yozilgan" : "tanlanmagan"}`);
        seen.add(orderId); want.push({ amount, orderId, chatId: String(p.chatId || "").slice(0, 40) });
      }
    }
    const sum = want.reduce((a, p) => a + p.amount, 0);
    if (sum > total) return bad("over_total", `Taqsimlangan (${fmt(sum)}) kirimdan (${fmt(total)}) ko'p`);
    const old = oneP ? [{ orderId: one.id, orderNumber: one.orderNumber || "", customer: one.customer || "", title: String(one.title || one.materialType || "").slice(0, 80), paymentId: oneP.id, amount: Math.round(Number(oneP.amount) || 0),
      ...(/^(Karta|Smeta .* avansi)/.test(String(oneP.comment || "")) ? {} : { prevDate: oneP.date }) }] : liveParts(it.split, orders()); // CRM'da qo'lda yozilgan to'lov tasdiqlangan bo'lsa — yechilganda o'chmaydi, yana kutiladi
    const touched = new Set(old.map((s) => s.orderId));
    const mine = new Set(old.map((s) => s.paymentId)), alien = holders(orders(), it.id).filter((h) => !mine.has(h.payment.id));
    if (alien.length) return bad("card_linked", heldMsg(alien), 409);
    const out = [];
    try {
      const keep = new Map();
      for (const s of old) {
        const w = want.find((x) => x.orderId === s.orderId);
        if (w && w.amount === s.amount) keep.set(s.orderId, s); else drop(s, user);
      }
      for (const w of want) {
        if (w.orderId && keep.has(w.orderId)) { // summasi o'zgarmagan ulush joyida qoladi, lekin yangi tanlangan chat yoziladi
          const s = keep.get(w.orderId), os = orders(), pp = w.chatId && (os.find((o) => o && o.id === s.orderId)?.payments || []).find((x) => x && x.id === s.paymentId);
          if (pp && pp.chatId !== w.chatId) { pp.chatId = w.chatId; write("uvix:orders", os); }
          out.push(s); continue;
        }
        const orderId = w.orderId || quotes.openSplitOrder({ ...w.open, date: day(it.at), user, comment: "Karta taqsimoti" }).id;
        out.push({ ...put(orderId, w.amount, it, user), ...(w.open || old.some((s) => s.created && s.orderId === orderId) ? { created: true } : {}) });
        if (w.chatId) { // to'lov qaysi chat asosida yozilgani
          const os = orders(), pp = (os.find((o) => o && o.id === orderId)?.payments || []).find((x) => x && x.id === out[out.length - 1].paymentId);
          if (pp) { pp.chatId = w.chatId; write("uvix:orders", os); }
        }
        touched.add(orderId);
      }
      for (const s of old) if (s.created && !out.some((x) => x.orderId === s.orderId)) quotes.dropFreshOrder(s.orderId, user);
    } catch (e) { return bad("bad_request", e.message, e.status || 400); }
    it.split = out.length ? out : null;
    it.orderId = out[0]?.orderId || null;
    it.paymentId = out[0]?.paymentId || null;
    it.label = !out.length ? null : out.length === 1 ? `${out[0].orderNumber} · ${out[0].customer}` : `${out.length} ta buyurtmaga bo'lindi`;
    it.updatedAt = new Date().toISOString(); it.updatedBy = user.name;
    write(KEY, state);
    const { sig, ...item } = it; // eslint-disable-line no-unused-vars
    res.json({ ok: true, item, rest: total - sum, orders: orders().filter((o) => o && touched.has(o.id)) });
  };
  app.put("/api/card-tx/:id/split", requireAuth, requireAdmin, atomic.route(split));
  return { split };
};
module.exports.liveParts = liveParts;
