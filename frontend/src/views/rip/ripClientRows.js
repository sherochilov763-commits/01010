// ripClientRows.js — «Mijozlar va to'lovlari» Exceli: qatorlar (sof funksiya — unit test bilan). Tasdiqlangan chizma, 2026-12-30.
// ASOS — Telegram akkaunt (2027-01-02): to'lov Pul bo'limida qaysi akkauntga bog'langan bo'lsa (to'lovdagi chatId), o'shaniki;
// bitta akkauntga bog'langan puli bor buyurtma (fayllari bilan) ham o'shaniki, buyurtmada qanday nom yozilganidan qat'i nazar.
// To'lovda akkaunt bo'lmasa: buyurtma chati → lid chati. Ismi bir xil ikki mijozning puli qo'shilmaydi.
// Chati yo'q buyurtma: telefoni bir xil chatga, bo'lmasa shu ismli YAGONA chatga (telefoni zid bo'lmasa) qo'shiladi; aks holda alohida turadi.
// To'lov — qaysi sanada bo'lsa ham; tasdiqlanmagani alohida qator, jamiga kirmaydi (qarz qoidasi CRM'dagidek: finance.js isWaitingPay).
import { custKey, phoneKey } from "../../lib/custKeys.js";
import { isWaitingPay } from "../../lib/finance.js";
import { reportRows } from "./ripReportRows.js";

const TYPE = { naqd: "Naqd", karta: "Karta", bank: "Bank", perechisleniye: "Bank" };
const dayDate = (d) => (/^\d{4}-\d{2}-\d{2}/.test(String(d)) ? new Date(`${String(d).slice(0, 10)}T00:00:00Z`) : null);
const num = (v) => Math.round(Number(v) || 0);
const only = (set) => (set?.size === 1 ? [...set][0] : null);
const add = (m, k, v) => { if (k) m.set(k, (m.get(k) || new Set()).add(v)); };

export function clientIndex(orders, leads, profiles = []) {
  const root = new Map(); // birlashtirilgan nomlar → bitta nom
  for (const p of profiles || []) if (p && !p.deletedAt) for (const k of [p.key, ...(p.aliases || [])]) if (k) root.set(k, p.key || k);
  const nameKey = (n) => { const k = custKey(n); return root.get(k) || k; };
  const live = (leads || []).filter((l) => l && !l.deletedAt);
  const byId = new Map(live.map((l) => [String(l.id), l])), byOrder = new Map();
  for (const l of live) for (const id of [l.orderId, ...(l.orderIds || [])]) if (id && !byOrder.has(String(id))) byOrder.set(String(id), l);
  const leadOf = (o) => (o.leadId && byId.get(String(o.leadId))) || byOrder.get(String(o.id)) || null;
  const paid = (o) => only(new Set((o.payments || []).filter((p) => p && !p.deletedAt && p.chatId).map((p) => String(p.chatId))));
  const direct = (o) => paid(o) || String(o.telegramChatId || leadOf(o)?.telegramChatId || "");
  const phoneOf = (o) => phoneKey(o.phone) || phoneKey(leadOf(o)?.phone);
  const chatsByName = new Map(), chatsByPhone = new Map(), phonesByChat = new Map(), info = new Map();
  const learn = (chat, name, phone) => { add(chatsByName, nameKey(name), chat); add(chatsByPhone, phone, chat); if (phone) add(phonesByChat, chat, phone); };
  for (const l of live) if (l.telegramChatId) {
    const c = String(l.telegramChatId), was = info.get(c);
    info.set(c, { name: was?.name || l.customer || "", username: was?.username || String(l.telegramUsername || "").replace(/^@/, "") });
    learn(c, l.customer, phoneKey(l.phone));
  }
  for (const o of orders || []) if (o && !o.deletedAt && direct(o)) learn(direct(o), o.customer, phoneOf(o));
  const byName = (name) => `n:${nameKey(name) || "noma'lum"}`;
  // guess — chat ham, telefon ham yo'q: faqat ism mos kelgani uchun qo'shildi (faylda «Ism bo'yicha qo'shildi» deb turadi)
  function find(o) {
    const c = direct(o);
    if (c) return { key: `c:${c}` };
    const ph = phoneOf(o), byPh = ph && only(chatsByPhone.get(ph));
    if (byPh) return { key: `c:${byPh}` };
    const same = only(chatsByName.get(nameKey(o.customer))), known = same && phonesByChat.get(same);
    if (same && !(ph && known && !known.has(ph))) return { key: `c:${same}`, guess: true };
    // shu ismli chat bor-u, lekin telefon boshqa — bu boshqa odam: telefoni bilan ajraladi
    return { key: ph && chatsByName.has(nameKey(o.customer)) ? `${byName(o.customer)}|${ph}` : byName(o.customer) };
  }
  return { find, keyOf: (o) => find(o).key, byName, info };
}

// jobs — davrdagi ishlar. range — [dan, gacha]: berilsa, shu davrda puli tushgan, lekin RIP fayli yo'q mijozlar ham chiqadi (files bo'sh, ro'yxat oxirida).
// names — { chatId: { name, username } }: lidi yo'q akkauntning Telegram'dagi nomi
export function clientReport(jobs, orders, leads, profiles = [], held = [], { range = null, names = {} } = {}) {
  const live = (orders || []).filter((o) => o && !o.deletedAt);
  const byId = new Map(live.map((o) => [String(o.id), o])), ix = clientIndex(live, leads, profiles);
  const groups = new Map();
  const inP = (d) => !!range && String(d || "") >= range[0] && String(d || "") <= range[1];
  const at = (key, name, username) => {
    if (!groups.has(key)) {
      const chatId = key.startsWith("c:") ? key.slice(2) : null, x = chatId ? ix.info.get(chatId) : null, t = (chatId && names[chatId]) || {};
      groups.set(key, { key, chatId, name: x?.name || "", tgName: t.name || "", alt: "", username: x?.username || String(t.username || "").replace(/^@/, ""), files: [], bare: [], pays: [], show: false, sum: 0, paid: 0, debt: 0, over: 0, pending: 0, orders: 0, held: 0, inRange: 0 });
    }
    const g = groups.get(key);
    g.alt ||= name || ""; g.username ||= String(username || "").replace(/^@/, "");
    return g;
  };
  const sorted = jobs.filter((j) => j.link).sort((a, b) => String(a.at).localeCompare(String(b.at)) || a.id - b.id);
  const rows = reportRows(sorted, live); // shu tartibda; summa buyurtmaning birinchi faylida
  const withFile = new Set();
  sorted.forEach((j, i) => {
    const o = j.link.kind === "order" ? byId.get(String(j.link.orderId)) : null;
    const g = at(j.link.kind === "chat" ? `c:${j.link.chatId}` : o ? ix.keyOf(o) : ix.byName(j.link.client), j.link.client || o?.customer, j.link.kind === "chat" ? j.link.username : "");
    if (o) withFile.add(String(o.id));
    g.files.push(rows[i]); g.show = true;
  });
  const refs = new Map(); // bitta kirimdan nechta to'lov chiqqan (taqsimlangan)
  for (const o of live) for (const p of o.payments || []) if (p && !p.deletedAt && p.fact?.ref) refs.set(p.fact.ref, (refs.get(p.fact.ref) || 0) + 1);
  for (const o of [...live].sort((a, b) => String(a.date).localeCompare(String(b.date)))) {
    const { key, guess } = ix.find(o), g = at(key, o.customer);
    const how = guess ? "Ism bo'yicha qo'shildi" : "";
    const ref = o.orderNumber || "", total = num(o.agreementUzs), payers = [];
    let paid = 0; // buyurtmaga tushgani — qarz shundan; pulning o'zi to'lagan akkauntda bir marta sanaladi
    for (const p of o.payments || []) {
      if (!p || p.deletedAt) continue;
      const amount = num(p.amount), ok = !isWaitingPay(p), to = p.chatId ? at(`c:${p.chatId}`, o.customer) : g;
      if (to !== g) payers.push(to);
      if (ok) { paid += amount; to.paid += amount; if (inP(p.date)) to.inRange += amount; } else to.pending += amount;
      if (inP(p.date)) to.show = true;
      const usd = p.cur === "usd" && Number(p.usd) > 0 ? `$${Number(p.usd)}` : "", split = p.fact?.ref && refs.get(p.fact.ref) > 1 ? "Bitta to'lovdan bo'lingan" : "";
      to.pays.push({ type: TYPE[p.paymentType] || p.paymentType || "Naqd", at: dayDate(p.date), day: String(p.date || ""), amount, ok, ref, note: [usd, split, to === g ? (p.chatId ? "" : how) : "Boshqa mijozning buyurtmasiga to'lagan"].filter(Boolean).join(" · ") });
    }
    g.orders++; g.sum += total; g.debt += Math.max(0, total - paid); g.over += Math.max(0, paid - total); g.payers = [...(g.payers || []), ...payers];
    if (!withFile.has(String(o.id))) g.bare.push({ title: o.title || o.materialType || "Buyurtma", at: dayDate(o.date), ref, sum: total || null, note: [how, payers.length ? "To'lovi boshqa akkauntdan" : ""].filter(Boolean).join(" · ") });
  }
  // Buyurtmasiz pul: to'langanga kiradi, lekin hech qaysi buyurtmaning qarzini kamaytirmaydi (CRM'dagidek)
  for (const c of held || []) for (const p of c.pays || []) {
    const g = at(`c:${c.chatId}`, c.name, c.username), amount = num(p.amount);
    g.held += amount; g.paid += amount;
    if (inP(p.date)) { g.inRange += amount; g.show = true; }
    g.pays.push({ type: TYPE[p.type] || "Naqd", at: dayDate(p.date), day: String(p.date || ""), amount, ok: true, held: true, ref: "", note: "Buyurtmasi hali yo'q" });
  }
  // Ko'rsatilayotgan buyurtmaning puli boshqa akkauntdan bo'lsa — o'sha akkaunt ham chiqadi, pul izsiz qolmasin
  for (const g of groups.values()) if (g.show) for (const x of g.payers || []) x.show = true;
  const out = [...groups.values()].filter((g) => g.show);
  for (const g of out) { g.name ||= g.tgName || g.alt || "Noma'lum"; g.pays.sort((a, b) => a.day.localeCompare(b.day)); }
  return out.sort((a, b) => (b.files.length > 0) - (a.files.length > 0) || a.name.localeCompare(b.name) || a.key.localeCompare(b.key));
}
// Hech kimga bog'lanmaganlar: davrdagi RIP fayllar va kirimlar (open = null — kirimlarni ko'rish huquqi yo'q). Mijozlar jamiga kirmaydi.
export function looseReport(jobs, open, range, skipped = 0) {
  const pays = open && open.filter((p) => !range || (p.date >= range[0] && p.date <= range[1])).map((p) => ({ ...p, type: TYPE[p.type] || "Naqd", at: dayDate(p.date) }));
  return { files: reportRows(jobs.filter((j) => !j.link), []), pays, skipped };
}
