// pay-match.js — 178: kartaga tushgan (yoki chiqqan) pul — o'sha paytda yozgan chatlar. Faqat TAKLIF: bog'lashni rahbar bosadi.
// Xabardagi summa: «1 500 000», «1.500.000», «1500000», «1,5 mln», «1.5mln», «1500 ming», «500 ming».
const PAY_WORDS = /(tashla|tashad|o['ʻ’`]?tkaz|otkaz|to['ʻ’`]?la|tola|jo['ʻ’`]?nat|jonat|yubord|перев|скину|скинул|оплат|отправ|чек)/i;

function parseAmounts(text) {
  const s = String(text || "").toLowerCase().replace(/ /g, " ");
  const out = new Set();
  for (const m of s.matchAll(/(\d+(?:[.,]\d+)?)\s*(mln|млн|million|m\b)/g)) out.add(Math.round(parseFloat(m[1].replace(",", ".")) * 1e6));
  for (const m of s.matchAll(/(\d{1,3}(?:[ .]\d{3})*|\d+)\s*(ming|минг|тыс|k\b)/g)) out.add(Math.round(Number(m[1].replace(/[ .]/g, "")) * 1e3));
  for (const m of s.matchAll(/\d{1,3}(?:[ .,]\d{3})+|\d{4,}/g)) { const n = Number(m[0].replace(/[ .,]/g, "")); if (n >= 1000) out.add(n); }
  return [...out].filter((n) => n > 0 && n < 1e12);
}
const sameAmount = (a, b) => Math.abs(Math.round(a) - Math.round(b)) <= Math.max(1, Math.round(b) * 0.0005);

// msgs: [{ chatId, msg }] — vaqt oralig'idagi xabarlar. Natija: chatlar, eng ehtimollisi birinchi.
// 182: dir="out" (kartadan chiqqan pul) — dalil bizning xabarimiz («o'tkazdim», summa) va ularning faktura/chek rasmi.
// proof — pul vaqtiga ±2 soat ichidagi eng yaqin rasm/hujjat (ularniki).
function rankChats(msgs, { at, amount, dir = "in" }) {
  const t0 = Date.parse(at);
  const by = new Map();
  for (const { chatId, msg: m } of msgs) {
    const d = Date.parse(m.date);
    if (!Number.isFinite(d)) continue;
    const c = by.get(chatId) || { chatId, score: 0, amountHit: false, words: false, photo: false, nearest: Infinity, hits: [], last: null };
    const mins = Math.abs(d - t0) / 60000;
    c.nearest = Math.min(c.nearest, mins);
    if (!c.last || String(m.date) > String(c.last.date)) c.last = { text: String(m.text || (m.mediaType === "photo" ? "📷 Rasm" : m.fileName || "")).slice(0, 140), date: m.date, out: !!m.out };
    const isPh = m.mediaType === "photo" || m.mediaType === "document";
    if (!m.out && isPh && m.mediaUrl && mins <= 120 && (!c.proof || mins < c.proof.mins)) c.proof = { id: m.id, url: m.mediaUrl, date: m.date, mediaType: m.mediaType, fileName: m.fileName || null, mins };
    const out = dir === "out";
    if (!m.out || out) {
      const txt = String(m.text || "");
      const amt = amount && parseAmounts(txt).some((n) => sameAmount(n, amount));
      const w = (out ? m.out : true) && PAY_WORDS.test(txt);
      const ph = !m.out && isPh;
      if (amt) c.amountHit = true;
      if (w) c.words = true;
      if (ph) c.photo = true;
      if (amt || w || ph) c.hits.push({ id: m.id, text: txt.slice(0, 140) || (ph ? "📷 Rasm" : ""), date: m.date, amount: !!amt, photo: ph });
    }
    by.set(chatId, c);
  }
  for (const c of by.values()) c.score = (c.amountHit ? 100 : 0) + (c.words ? 30 : 0) + (c.photo ? 20 : 0) + Math.max(0, 30 - c.nearest / 4);
  return [...by.values()].sort((a, b) => b.score - a.score || a.nearest - b.nearest).slice(0, 40)
    .map((c) => ({ ...c, nearest: Math.round(c.nearest), hits: c.hits.slice(-3), proof: c.proof ? { id: c.proof.id, url: c.proof.url, date: c.proof.date, mediaType: c.proof.mediaType, fileName: c.proof.fileName } : null }));
}

module.exports = { parseAmounts, rankChats, sameAmount, PAY_WORDS };
