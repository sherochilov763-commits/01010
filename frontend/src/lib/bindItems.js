// bindItems.js — «Pulni bog'lash» oynasi uchun yagona ro'yxat: karta kirimi/chiqimi, naqd kirim, yozilgan rasxodlar (30.12.2026).
// Har yozuv: { id, src: "card"|"cash"|"tx", dir, amount, at, merchant, kind, card?, line?, linked: null | { parts, cat?, sub? }, rest }
// linked — bog'langani (o'zgartirsa, yechsa bo'ladi); rest — hali bog'lanmagan qismi (0 — yopiq).
import { localDateStr } from "./format.js";
import { splitRest } from "./cardSplit.js";

const naqd = (t) => (t || "naqd") === "naqd";
const timeOf = (createdAt, date) => { const c = createdAt ? new Date(createdAt) : null; return c && !Number.isNaN(+c) && localDateStr(c) === date ? createdAt : new Date(`${date}T12:00:00`).toISOString(); };

export function cashItem(r) {
  return { id: `cash:${r.id}`, cashId: r.id, src: "cash", dir: "in", amount: Number(r.amount) || 0, at: timeOf(r.createdAt, r.date), merchant: r.note || "Boshqa kirim", kind: "Naqd", line: r.to?.line || "UVIXPRINT", who: r.createdBy || "", card: "" };
}

export function bindItems({ cardItems = [], transfers = [], transactions = [], orders = [] }) {
  const by = new Map(orders.map((o) => [o.id, o]));
  const payOf = (oid, pid) => { const o = by.get(oid); return o && !o.deletedAt ? (o.payments || []).find((p) => p && p.id === pid && !p.deletedAt) : null; };
  const part = (oid, amount, extra) => { const o = by.get(oid); return { orderId: oid, amount: Math.round(Number(amount) || 0), orderNumber: o?.orderNumber || "", customer: o?.customer || "", title: o?.title || o?.materialType || "", ...extra }; };
  const txs = new Map(transactions.filter((t) => t && !t.deletedAt).map((t) => [t.id, t]));
  const out = [], fromCard = new Set();
  for (const t of cardItems) {
    if (!t || t.personal) continue;
    const amount = Math.round(Number(t.amount) || 0), base = { ...t, src: "card", amount };
    if (t.dir === "in") {
      if (t.txId) continue;
      const parts = t.split?.length ? t.split.map((s) => part(s.orderId, s.amount, { chatId: payOf(s.orderId, s.paymentId)?.chatId || null })) : t.orderId ? [part(t.orderId, payOf(t.orderId, t.paymentId)?.amount || amount)] : [];
      out.push({ ...base, linked: parts.length ? { parts } : null, rest: parts.length ? splitRest(t) : amount });
    } else {
      if (t.orderId) continue;
      const list = [...new Set([t.txId, ...(t.txIds || [])].filter(Boolean))]; list.forEach((x) => fromCard.add(x));
      const live = list.map((x) => txs.get(x)).filter(Boolean);
      out.push({ ...base, linked: live.length ? expLink(live, part) : null, rest: live.length ? 0 : amount });
    }
  }
  for (const r of transfers) {
    if (!r || r.kind !== "income" || !naqd(r.to?.type)) continue;
    const c = cashItem(r);
    if (!r.deletedAt) { out.push({ ...c, linked: null, rest: c.amount }); continue; }
    if (!r.linked) continue;
    const parts = (r.linked.split || [r.linked]).filter((l) => payOf(l.orderId, l.paymentId)).map((l) => part(l.orderId, payOf(l.orderId, l.paymentId).amount, { chatId: l.chatId || null }));
    if (!parts.length) continue;
    const rest = r.linked.restId && transfers.find((x) => x && x.id === r.linked.restId);
    out.push({ ...c, ...(rest?.linked ? { amount: parts.reduce((a, p) => a + p.amount, 0) } : {}), linked: { parts }, rest: 0 });
  }
  const groups = new Set();
  for (const t of transactions) {
    if (!t || t.deletedAt || (t.type || "chiqim") !== "chiqim" || fromCard.has(t.id) || (t.splitGroup && groups.has(t.splitGroup))) continue;
    const list = t.splitGroup ? transactions.filter((x) => x && !x.deletedAt && x.splitGroup === t.splitGroup) : [t];
    if (t.splitGroup) groups.add(t.splitGroup);
    out.push({ id: `tx:${t.id}`, txId: t.id, txIds: list.map((x) => x.id), src: "tx", dir: "out", amount: Math.round(list.reduce((a, x) => a + (Number(x.amount) || 0), 0)), at: timeOf(t.createdAt, t.date), merchant: t.note || t.category || "Rasxod", kind: t.paymentType || "naqd", card: "", linked: expLink(list, part), rest: 0 });
  }
  return out;
}
function expLink(list, part) {
  const t = list[0];
  return { parts: list.filter((x) => x.relatedOrderId).map((x) => part(x.relatedOrderId, x.amount)), cat: t.category || "", sub: t.subcategory || "", chatId: t.telegramChatId || null, proof: t.proofUrl || null };
}
