// transfers-guard.js — kassa yozuvlari (uvix:transfers: boshqa kirim, o'tkazma, sanash, boshlang'ich qoldiq, almashtirish).
// Eskirgan brauzer nusxasi server/bot yozganini o'chirib yubormasin:
//   • ro'yxatda yo'q yozuv — saqlanib qoladi (o'chirish faqat deletedAt belgisi bilan);
//   • buyurtmaga bog'langan kirim bog'lanmagan nusxa bilan almashmaydi (pul ikki marta sanalmasin);
//   • oyni yopish yozuvi (close) faqat server orqali (month-close.js) — brauzerdan kelgani hisobga olinmaydi;
//   • serverda keyinroq o'zgargan (tahrir, o'chirish, tiklash) yozuv eskisi bilan almashmaydi.
const stamp = (x) => [x.editedAt, x.deletedAt, x.restored?.at, x.removed?.at, x.linked?.at].filter(Boolean).map(String).sort().pop() || "";

function guardTransfers(next, old) {
  if (!Array.isArray(next)) return next;
  const prev = (Array.isArray(old) ? old : []).filter((x) => x && x.id != null);
  const known = new Set(prev.map((x) => String(x.id)));
  const inc = new Map(next.filter((x) => x && x.id != null).map((x) => [String(x.id), x]));
  const fresh = [...inc.values()].filter((x) => !known.has(String(x.id)) && x.kind !== "close");
  const kept = prev.map((o) => {
    const n = inc.get(String(o.id));
    if (!n || o.kind === "close" || n.kind === "close") return o;
    if (o.linked && !n.linked) return o;
    return stamp(o) > stamp(n) ? o : n;
  });
  return [...fresh, ...kept];
}
module.exports = { guardTransfers };
