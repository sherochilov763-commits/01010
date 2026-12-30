// cardSplit.js — bir nechta buyurtmaga taqsimlangan karta kirimi (backend/card-split.js bilan bir qoida)
export const splitSum = (t) => (t?.split || []).reduce((a, p) => a + (Number(p.amount) || 0), 0);
// Hali bog'lanmagan qismi (taqsimlanmagan kirimda — 0: u oddiy «bog'lanmagan» yozuv)
export const splitRest = (t) => (t?.split?.length ? Math.max(0, Math.round(Number(t.amount) || 0) - splitSum(t)) : 0);
// Buyurtma yoki undagi to'lov o'chirilgan bo'lsa — bog'lanish ham yo'q: kirim yana «bog'lanmagan» (pul yo'qolib qolmasin).
// Buyurtmalar hali yuklanmagan bo'lsa — tegilmaydi.
export function liveSplit(items, orders) {
  if (!orders?.length) return items || [];
  const by = new Map(orders.map((o) => [o.id, o]));
  const alive = (oid, pid) => { const o = by.get(oid); return !!o && !o.deletedAt && (!pid || (o.payments || []).some((p) => p && p.id === pid && !p.deletedAt)); };
  const free = (t) => ({ ...t, split: null, orderId: null, paymentId: null, label: null });
  return (items || []).map((t) => {
    if (!t || t.dir !== "in") return t;
    if (!t.split?.length) return t.orderId && !alive(t.orderId, t.paymentId) ? free(t) : t;
    const split = t.split.filter((s) => alive(s.orderId, s.paymentId));
    if (split.length === t.split.length) return t;
    return split.length ? { ...t, split, orderId: split[0].orderId, paymentId: split[0].paymentId, label: split.length === 1 ? `${split[0].orderNumber} · ${split[0].customer}` : `${split.length} ta buyurtmaga bo'lindi` } : free(t);
  });
}
// To'lov(lar) tiklansa, karta kirimi o'z summasidan ko'p sanaladimi? Ko'p bo'lsa — hozir qaysi buyurtmada turgani qaytadi.
export function overHeld(orders, pays, items) {
  const cap = new Map((items || []).map((t) => [t.id, Math.round(Number(t.amount) || 0)])), ids = new Set(pays.map((p) => p.id));
  for (const ref of new Set(pays.filter((p) => p.fact?.by === "card" && cap.has(p.fact.ref)).map((p) => p.fact.ref))) {
    const now = (orders || []).filter((o) => o && !o.deletedAt).flatMap((o) => (o.payments || []).filter((p) => p && !p.deletedAt && !ids.has(p.id) && p.fact?.by === "card" && p.fact.ref === ref).map((p) => ({ o, p })));
    const sum = [...now.map((x) => x.p), ...pays.filter((p) => p.fact?.ref === ref)].reduce((a, p) => a + (Number(p.amount) || 0), 0);
    if (now.length && sum > cap.get(ref)) return now[0].o;
  }
  return null;
}
