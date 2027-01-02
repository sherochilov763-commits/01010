// orderPays.js — buyurtmaning to'lovlari bitta ustunda (Mijoz bo'yicha ko'rinish va uning Excel'i — bir xil matn)
import { activePayments, isWaitingPay, payTypeOf } from "./finance.js";
export const PAY_NAME = { naqd: "Naqd", karta: "Karta", bank: "Bank" };
const keyOf = (p) => (p.fact?.ref ? `${p.fact.by}:${p.fact.ref}` : p.batchId ? `b:${p.batchId}` : "");
// Bitta kirim nechta buyurtmaga bo'lingan: kalit → { total, ids }
export function splitIndex(orders) {
  const m = new Map();
  for (const o of orders || []) if (o && !o.deletedAt) for (const p of activePayments(o)) {
    const k = keyOf(p); if (!k) continue;
    const x = m.get(k) || { total: 0, ids: new Set() };
    x.total += Number(p.amount) || 0; x.ids.add(o.id); m.set(k, x);
  }
  return m;
}
export function payLines(order, idx) {
  return activePayments(order).map((p) => {
    const s = idx?.get(keyOf(p)), d = String(p.date || "");
    return { id: p.id, name: PAY_NAME[payTypeOf(p.paymentType)], date: d, day: d.length >= 10 ? `${d.slice(8, 10)}.${d.slice(5, 7)}` : "", amount: Number(p.amount) || 0, waiting: isWaitingPay(p), split: s && s.ids.size > 1 ? { total: s.total, n: s.ids.size, ids: [...s.ids] } : null };
  }).sort((a, b) => a.date.localeCompare(b.date));
}
