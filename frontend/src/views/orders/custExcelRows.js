// custExcelRows.js — «Mijoz bo'yicha» Excel qatorlari (sof funksiya — unit test bilan)
import { orderDebt, orderTotalPaid } from "../../lib/finance.js";
import { payLines } from "../../lib/orderPays.js";
const f = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+$)/g, " ");
// Matn: bitta to'lov — bir qator; bo'lingan yoki tasdiqlanmagan bo'lsa, tagida izohi
export function payText(lines) {
  if (!lines.length) return [{ t: "To'lov yo'q", tone: "warn" }];
  return lines.flatMap((p) => [{ t: `${p.waiting ? "!" : "✓"} ${p.name} ${p.day} — ${f(p.amount)}`, tone: p.waiting ? "warn" : "ok" },
    ...(p.waiting ? [{ t: "tasdiqlanmagan, jamiga kirmaydi", tone: "note" }] : []), ...(p.split ? [{ t: `${f(p.split.total)} ${p.split.n} ta buyurtmaga bo'lingan`, tone: "note" }] : [])]);
}
// groups: [{ name, sub, orders }] → [{ kind: "client", … } | { kind: "order", … }]
export function custExcelRows(groups, { idx, stage, area, title }) {
  const out = []; let n = 0;
  for (const g of groups) {
    if (!g.orders.length) continue;
    const head = { kind: "client", name: g.name, sub: g.sub || "", chatId: g.chatId || null, count: g.orders.length, pays: 0 };
    out.push(head);
    for (const o of [...g.orders].sort((a, b) => String(a.date).localeCompare(String(b.date)) || String(a.orderNumber).localeCompare(String(b.orderNumber)))) {
      const lines = payLines(o, idx); head.pays += lines.filter((p) => !p.waiting).length;
      out.push({ kind: "order", n: ++n, id: o.id, name: g.name, sub: head.sub, chatId: head.chatId, number: o.orderNumber || "", title: title(o), date: String(o.date || "").slice(0, 10), stage: stage(o), m2: area(o), sum: Number(o.agreementUzs) || 0, pays: payText(lines), paid: orderTotalPaid(o), debt: orderDebt(o) });
    }
  }
  return out;
}
