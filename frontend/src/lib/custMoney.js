// custMoney.js — mijoz kartasi (B ko'rinishi, 31.12.2026): ishlar ⇄ to'lovlar.
// Bir nechta ishga bo'lingan pul BITTA to'lov bo'lib ko'rinadi: karta xabari yoki naqd kirim (fact.ref), umumiy to'lov (batchId).
import { activePayments, isWaitingPay, payTypeOf } from "./finance.js";

export function payGroups(orders) {
  const by = new Map();
  for (const o of orders || []) for (const p of activePayments(o)) {
    const wait = isWaitingPay(p), key = p.fact?.ref ? `f:${p.fact.by}:${p.fact.ref}` : p.batchId ? `b:${p.batchId}:${payTypeOf(p.paymentType)}:${wait ? 1 : 0}` : `p:${p.id}`;
    const g = by.get(key) || { key, date: "", at: "", type: payTypeOf(p.paymentType), card: p.fact?.card || "", waiting: wait, amount: 0, to: [] };
    const amount = Number(p.amount) || 0, t = g.to.find((x) => x.orderId === o.id);
    if (t) t.amount += amount; else g.to.push({ orderId: o.id, amount });
    g.amount += amount;
    if (String(p.date || "") > g.date) g.date = String(p.date || "");
    if (String(p.createdAt || "") > g.at) g.at = String(p.createdAt || "");
    by.set(key, g);
  }
  return [...by.values()].sort((a, b) => b.date.localeCompare(a.date) || b.at.localeCompare(a.at));
}
