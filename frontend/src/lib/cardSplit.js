// cardSplit.js — bir nechta buyurtmaga taqsimlangan karta kirimi (backend/card-split.js bilan bir qoida)
export const splitSum = (t) => (t?.split || []).reduce((a, p) => a + (Number(p.amount) || 0), 0);
// Hali bog'lanmagan qismi (taqsimlanmagan kirimda — 0: u oddiy «bog'lanmagan» yozuv)
export const splitRest = (t) => (t?.split?.length ? Math.max(0, Math.round(Number(t.amount) || 0) - splitSum(t)) : 0);
// Buyurtmadagi to'lov o'chirilgan bo'lsa — ulush ham yo'q; hammasi o'chgan bo'lsa — kirim yana bog'lanmagan
export function liveSplit(items, orders) {
  if (!(items || []).some((t) => t?.split?.length)) return items || [];
  const by = new Map((orders || []).map((o) => [o.id, o]));
  return items.map((t) => {
    if (!t?.split?.length) return t;
    const split = t.split.filter((s) => { const o = by.get(s.orderId); return !o || (o.payments || []).some((p) => p && p.id === s.paymentId && !p.deletedAt); });
    if (split.length === t.split.length) return t;
    return split.length ? { ...t, split, orderId: split[0].orderId, paymentId: split[0].paymentId, label: split.length === 1 ? `${split[0].orderNumber} · ${split[0].customer}` : `${split.length} ta buyurtmaga bo'lindi` }
      : { ...t, split: null, orderId: null, paymentId: null, label: null };
  });
}
