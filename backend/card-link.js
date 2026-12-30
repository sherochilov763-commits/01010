// card-link.js — bitta karta kirimi faqat bir joyda sanaladi (30.12.2026, dublikatlar tuzatildi).
// Haqiqat manbai — buyurtmalardagi tirik to'lovlar: fact.by "card", fact.ref = karta yozuvining id'si.
// Shu kirimni allaqachon ushlab turgan boshqa to'lov bo'lsa, yangi bog'lash rad etiladi (eskirgan oyna, ikkinchi qurilma, qayta bosish).
const holders = (orders, ref, except = null) => (Array.isArray(orders) ? orders : []).filter((o) => o && !o.deletedAt)
  .flatMap((o) => (o.payments || []).filter((p) => p && !p.deletedAt && p.fact?.by === "card" && p.fact.ref === ref && p.id !== except).map((p) => ({ order: o, payment: p })));
const heldMsg = (h) => `Bu pul allaqachon bog'langan: ${[...new Set(h.map((x) => x.order.orderNumber || x.order.customer))].slice(0, 4).join(", ")}. Sahifani yangilang yoki avval o'sha bog'lanishni yeching`;
module.exports = { holders, heldMsg };
