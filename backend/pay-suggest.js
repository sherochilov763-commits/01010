// pay-suggest.js — 216: bog'lanmagan kirimga mos buyurtma TAKLIFI (tasdiqlangan chizma, 27-dekabr). Bog'lashni faqat rahbar bosadi.
//   Dalil shart (faqat summa teng bo'lsa — taklif YO'Q, noyabrda rad etilgan):
//     • naqd: izohda buyurtma raqami yoki mijoz ismi; yoki shu kuni chatda aynan shu summa yozilgan
//     • karta: pul vaqtiga ±2 soatda chatda shu summa yozilgan; yoki «tashladim»/chek yuborgan VA qarzi aynan teng
//   Summa buyurtma qarzidan oshmasligi kerak (yoki CRM'da xuddi shu to'lov «kutilmoqda»). Ko'pi bilan 2 ta; dalili teng 3+ buyurtma — hech narsa.
const { rankChats } = require("./pay-match");
const HOUR = 3600000, DAYS = 60, MAX = 80;
const LINE = (o) => (o?.subcategory === "UVONYX" ? "UVONYX" : "UVIXPRINT");
const payType = (t) => (t === "karta" ? "karta" : t === "bank" || t === "perechisleniye" ? "bank" : "naqd");
const live = (o) => (o.payments || []).filter((p) => p && !p.deletedAt);
const dueOf = (o) => Math.max(0, Math.round((Number(o.agreementUzs) || 0) - live(o).reduce((a, p) => a + (Number(p.amount) || 0), 0)));
const fmt = (n) => Math.round(Number(n) || 0).toLocaleString("ru-RU").replace(/[\s\u00a0\u202f,]/g, " ");
const hm = (iso) => new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Tashkent", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
// Ism so'zlari: apostrof va belgilar olib tashlanadi; umumiy so'zlar ism emas
const STOP = new Set(["naqd", "boshqa", "kirim", "eski", "prixod", "qilinmagan", "karta", "avans", "tolov", "mijoz", "buyurtma", "uchun", "berdi", "olib", "keldi", "pul", "opa", "aka", "uka", "print", "uvix", "onyx", "dizayn", "reklama", "group", "servis", "market"]);
const words = (s) => String(s || "").toLowerCase().replace(/[\u2018\u2019\u02bb\u02bc'`´]/g, "").split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 4 && !STOP.has(w) && !/^\d+$/.test(w));

function suggestFor(inc, { orders, leads, msgsBetween }) {
  const amount = Math.round(Number(inc.amount) || 0), type = inc.src === "cash" ? "naqd" : "karta";
  if (!(amount > 0)) return [];
  const cand = [];
  for (const o of orders) {
    if (!o || o.deletedAt || (inc.src === "cash" && LINE(o) !== inc.line)) continue;
    const pend = live(o).find((p) => !p.fact && payType(p.paymentType) === type && Math.round(Number(p.amount)) === amount);
    const due = dueOf(o);
    if (pend || due >= amount) cand.push({ o, due, pend });
  }
  if (!cand.length) return [];
  const found = new Map(); // orderId → { score, why }
  const put = (c, score, why) => { const x = found.get(c.o.id); if (!x || x.score < score) found.set(c.o.id, { c, score, why }); };
  if (inc.src === "cash") {
    const note = String(inc.note || ""), up = note.toUpperCase(), nw = new Set(words(note));
    for (const c of cand) {
      if (c.o.orderNumber && up.includes(String(c.o.orderNumber).toUpperCase())) put(c, 100, "Izohda buyurtma raqami yozilgan");
      else if (nw.size && words(c.o.customer).some((w) => nw.has(w))) put(c, 50, "Izohdagi ism mos");
    }
  }
  const t = Date.parse(inc.at), span = (inc.src === "cash" ? 12 : 2) * HOUR;
  if (Number.isFinite(t)) {
    const chats = rankChats(msgsBetween(new Date(t - span).toISOString(), new Date(t + span).toISOString()), { at: inc.at, amount });
    for (const ch of chats) {
      if (!ch.amountHit && (inc.src === "cash" || (!ch.words && !ch.photo))) continue;
      const mine = leads.filter((l) => l && !l.deletedAt && String(l.telegramChatId || "") === String(ch.chatId));
      const leadIds = new Set(mine.map((l) => l.id)), orderIds = new Set(mine.flatMap((l) => [...(l.orderIds || []), l.orderId]).filter(Boolean));
      const names = new Set(mine.map((l) => String(l.customer || "").trim().toLowerCase()).filter(Boolean));
      const hit = ch.hits.find((h) => h.amount) || ch.hits[ch.hits.length - 1];
      const at = hit?.date ? ` ${hm(hit.date)} da` : "";
      for (const c of cand) {
        if (!(orderIds.has(c.o.id) || leadIds.has(c.o.leadId) || String(c.o.telegramChatId || "") === String(ch.chatId) || names.has(String(c.o.customer || "").trim().toLowerCase()))) continue;
        if (ch.amountHit) put(c, 60, `Chatda${at} «${String(hit?.text || "").slice(0, 60)}» yozgan`);
        else if (c.due === amount || c.pend) put(c, ch.words ? 25 : 20, ch.words ? `Chatda${at} «${String(ch.hits.find((h) => h.text && !h.photo)?.text || hit?.text || "").slice(0, 60)}» yozgan` : `Chatda${at} chek yuborgan`);
      }
    }
  }
  const list = [...found.values()].map((x) => ({ ...x, score: x.score + (x.c.pend ? 40 : x.c.due === amount ? 30 : 0) }))
    .sort((a, b) => b.score - a.score || String(b.c.o.date || "").localeCompare(String(a.c.o.date || "")));
  if (!list.length) return [];
  const top = list.filter((x) => x.score === list[0].score);
  if (top.length > 2) return []; // qaysi biri ekani noaniq — taxmin qilmaymiz
  return (top.length === 2 ? top : list.filter((x, i) => i === 0 || (i === 1 && list[0].score - x.score <= 30 && x.c.o.customer === list[0].c.o.customer))).map(({ c, why }) => ({
    orderId: c.o.id, orderNumber: c.o.orderNumber || "", customer: c.o.customer || "", title: String(c.o.title || c.o.materialType || "").slice(0, 60),
    ...(c.pend ? { paymentId: c.pend.id } : {}), due: c.due,
    why: `${why} · ${c.pend ? "CRM'da shu to'lov kutilmoqda" : c.due === amount ? `qarzi ${fmt(c.due)}` : `qarzi ${fmt(c.due)}, shundan ${fmt(amount)} yopiladi`}`,
  }));
}

function registerPaySuggest(app, { read, requireAuth, chatStore, now = () => Date.now() }) {
  app.get("/api/kassa/suggest", requireAuth, (req, res) => {
    if (req.user.role !== "admin") return res.status(403).json({ error: "forbidden", message: "Faqat rahbar" });
    const from = now() - DAYS * 24 * HOUR, card = read("uvix:cardTx", {}) || {}, cfg = card.cards || {};
    const cash = (read("uvix:transfers", []) || []).filter((r) => r && r.kind === "income" && !r.deletedAt && payType(r.to?.type) === "naqd")
      .map((r) => ({ key: `cash:${r.id}`, src: "cash", amount: r.amount, line: r.to?.line || "UVIXPRINT", note: r.note, at: String(r.createdAt || "").length > 10 ? r.createdAt : `${r.date}T07:00:00.000Z` }));
    const cards = (Array.isArray(card.items) ? card.items : []).filter((t) => t && t.dir === "in" && !t.personal && !t.orderId && !t.txId && !cfg[t.card]?.hidden)
      .map((t) => ({ key: t.id, src: "card", amount: t.amount, at: t.at }));
    const ctx = { orders: read("uvix:orders", []) || [], leads: read("uvix:leads", []) || [], msgsBetween: (a, b) => (chatStore?.windowMsgs ? chatStore.windowMsgs(a, b) : []) };
    const out = {};
    for (const i of [...cash, ...cards].filter((x) => Date.parse(x.at) >= from).sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, MAX)) {
      const s = suggestFor(i, ctx);
      if (s.length) out[i.key] = s;
    }
    res.json({ suggestions: out });
  });
}
module.exports = { registerPaySuggest, suggestFor };
