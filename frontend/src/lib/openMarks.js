// openMarks.js — 215: kalendarda «ochiq» yozuvlar — kun bo'yicha.
//   in  — buyurtmaga bog'lanmagan kirim: karta kirimi (shaxsiy/bog'langan/ko'rildi emas) + naqd «Boshqa kirim» (bog'langani o'chiriladi)
//   out — rasxodga yozilmagan chiqim: karta chiqimi (rasxodga yozilmagan, shaxsiy/ko'rildi emas)
// old — 3 kundan oshgan (ramka bilan ko'rsatiladi).
import { localDateStr } from "./format.js";
import { splitRest } from "./cardSplit.js";

export const OLD_DAYS = 3;
const dayOf = (t) => (t.at ? localDateStr(new Date(t.at)) : String(t.date || "").slice(0, 10));
export const isOpenCard = (t) => !!t && !t.personal && !t.orderId && !t.txId && (t.dir === "in" || !t.seen); // «Ko'rildi» — faqat chiqim uchun

export function openMarks({ transfers = [], cardItems = [], cardsCfg = {}, line = null, card = null, cash = true, cards = true, dirs = ["in", "out"], today = localDateStr(new Date()) } = {}) {
  const m = new Map();
  const old = (d) => { const a = new Date(`${d}T12:00:00`), b = new Date(`${today}T12:00:00`); return (b - a) / 864e5 >= OLD_DAYS; };
  const add = (d, k, amt) => {
    if (!d) return;
    if (!m.has(d)) m.set(d, { in: 0, out: 0, inSum: 0, outSum: 0, inOld: false, outOld: false });
    const x = m.get(d); x[k] += 1; x[`${k}Sum`] += amt; if (old(d)) x[`${k}Old`] = true;
  };
  if (cash && dirs.includes("in")) {
    for (const r of transfers || []) {
      if (!r || r.deletedAt || r.kind !== "income" || (r.to?.type || "naqd") !== "naqd") continue;
      if (line && (r.to?.line || "UVIXPRINT") !== line) continue;
      add(r.date, "in", Number(r.amount) || 0);
    }
  }
  if (cards) {
    for (const t of cardItems || []) {
      const rest = splitRest(t); // qisman taqsimlangan kirim — faqat qolgani ochiq
      if (!t || !(isOpenCard(t) || rest) || !dirs.includes(t.dir)) continue;
      if (card && t.card !== card) continue;
      if (!card && t.card && cardsCfg[t.card]?.hidden) continue;
      if (line && !card && (cardsCfg[t.card]?.line || "UVIXPRINT") !== line) continue;
      add(dayOf(t), t.dir === "out" ? "out" : "in", rest || Number(t.amount) || 0);
    }
  }
  return m;
}

export function openTotals(m) {
  const s = { in: 0, out: 0, inSum: 0, outSum: 0, inOldest: null, outOldest: null };
  for (const [d, x] of m) {
    s.in += x.in; s.out += x.out; s.inSum += x.inSum; s.outSum += x.outSum;
    if (x.in && (!s.inOldest || d < s.inOldest)) s.inOldest = d;
    if (x.out && (!s.outOldest || d < s.outOldest)) s.outOldest = d;
  }
  return s;
}
