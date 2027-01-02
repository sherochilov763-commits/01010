// incomeAcc.js — kirim qaysi mijoz AKKAUNTIniki (Telegram chati): Pul → Kirimlar → «Vizual». Egasining qoidasi: «akkauntga bog'langan joyi asos».
// To'lov: o'zida yozilgan chat → buyurtma chati (RIP «Mijozlar va to'lovlari» Exceli bilan bitta qoida). Buyurtmasiz pul: «faqat mijozga» bog'langani (hold).
import { clientIndex } from "../views/rip/ripClientRows.js";

export function withAccounts(rows, { orders = [], leads = [], profiles = [], holds = {} } = {}) {
  const ix = clientIndex(orders, leads, profiles), by = new Map(orders.map((o) => [o.id, o]));
  return rows.map((r) => {
    const o = r.orderId ? by.get(r.orderId) : null, h = r.kind === "card" ? holds[`card:${r.card?.id}`] : r.kind === "income" ? holds[`cash:${r.src?.id}`] : null;
    const key = r.chatId ? `c:${r.chatId}` : h?.chatId ? `c:${h.chatId}` : o ? ix.keyOf(o) : "", chatId = key.startsWith("c:") ? key.slice(2) : null;
    return { ...r, order: o, held: !!h, acc: chatId ? { id: chatId, name: ix.info.get(chatId)?.name || h?.name || o?.customer || "Nomsiz akkaunt" } : null };
  });
}
// Akkauntlar — ko'p to'lagani tepada; bog'lanmaganlari alohida. Ikkalasining yig'indisi — jami kirim.
export function accountGroups(rows) {
  const m = new Map(), none = [];
  for (const r of rows) { if (!r.acc) { none.push(r); continue; } const g = m.get(r.acc.id) || { id: r.acc.id, name: r.acc.name, rows: [], sum: 0 }; g.rows.push(r); g.sum += r.amount; m.set(r.acc.id, g); }
  return { list: [...m.values()].sort((a, b) => b.sum - a.sum), none };
}
