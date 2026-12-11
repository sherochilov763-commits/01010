// FactTag.jsx — 174: to'lovning fakt holati. ✓ Fakt (karta xabari / sanalgan naqd / bank / rahbar) · ⏳ Fakt kutilmoqda ·
// «eski · sverka» (Pul hisobi boshlanishidan oldingi, hali tekshirilmagan). Buyurtma: «Pulsiz qabul qilingan».
import { useMemo } from "react";
import { pulStart } from "../lib/kassa.js";
import { useTransfers } from "../lib/transfers.js";
import { THEME } from "../theme.js";

export function usePulStart() {
  const tr = useTransfers();
  return useMemo(() => pulStart(tr || []), [tr]);
}
const BY = { card: "karta xabari", cash: "naqd", bank: "bank", manual: "rahbar" };
const tag = (bg, c) => ({ fontSize: 10.5, fontWeight: 700, padding: "1px 6px", borderRadius: 5, background: bg, color: c, whiteSpace: "nowrap", flexShrink: 0 });
export function FactTag({ p, start }) {
  if (!p || p.deletedAt) return null;
  if (p.fact) return <span data-fact="ok" title={`Fakt: ${BY[p.fact.by] || p.fact.by}${p.fact.card ? ` ••${p.fact.card}` : ""}${p.fact.who ? ` · ${p.fact.who}` : ""}`} style={tag(THEME.greenBg, THEME.greenText)}>✓ Fakt</span>;
  if (start && String(p.date || "") < start) return <span data-fact="old" title="Pul hisobi boshlanishidan oldin yozilgan — Pul → Kirimlar → Sverka'da tekshiriladi" style={tag(THEME.roseBg, THEME.rose)}>eski · sverka</span>;
  return <span data-fact="wait" title="CRM'ga yozilgan, lekin pul hali Pul bo'limida tasdiqlanmagan" style={tag(THEME.amberBg, THEME.amber)}>⏳ Fakt kutilmoqda</span>;
}
// Pul hisobi boshlangandan keyingi buyurtma, fakt to'lovi yo'q
export const isNoMoney = (o, start) => !!start && !!o && !o.deletedAt && String(o.date || "") >= start && !(o.payments || []).some((p) => p && !p.deletedAt && p.fact);
export function NoMoneyTag() {
  return <span data-no-money="1" title="Bu buyurtma uchun hali fakt pul yo'q (karta xabari / sanalgan naqd / bank)" style={tag(THEME.roseBg, THEME.rose)}>Pulsiz</span>;
}
