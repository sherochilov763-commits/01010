// accRows.js — Pul → Kirimlar → «Akkauntlar va PRN» Exceli: qatorlar (sof funksiya — unit test bilan). Tasdiqlangan chizma, 02.01.2027.
// ASOS — Telegram akkaunt: to'lov Pulda qaysi akkauntga bog'langan bo'lsa (to'lovdagi chatId), o'shaniki; bitta akkauntga bog'langan puli bor
// buyurtma (fayllari bilan) ham o'shaniki, buyurtmada qanday nom yozilganidan qat'i nazar. To'lovda akkaunt bo'lmasa: buyurtma chati → lid chati →
// telefoni bir xil chat → shu ismli YAGONA chat (telefoni zid bo'lmasa, «Ism bo'yicha qo'shildi» deb turadi). Aks holda alohida, «Telegram bog'lanmagan».
// Narx, print, material, qo'shimcha pul — buyurtma oynasidagi hisobning o'zi (orderMoney.js), qarz — finance.js. Ikkinchi hisob yo'q.
import { custKey, phoneKey } from "./custKeys.js";
import { isWaitingPay, orderDebt } from "./finance.js";
import { orderMoney } from "./orderMoney.js";
import { isWork, nthInMonth, orderLabel } from "./orderName.js";
import { payLines, splitIndex } from "./orderPays.js";

const num = (v) => Math.round(Number(v) || 0);
const day = (v) => (/^\d{4}-\d{2}-\d{2}/.test(String(v || "")) ? String(v).slice(0, 10) : "");
const only = (set) => (set?.size === 1 ? [...set][0] : null);
const add = (m, k, v) => { if (k) m.set(k, (m.get(k) || new Set()).add(v)); };
const isPrn = (j) => !/\.(bmp|tiff?|jpe?g|png|webp)$/i.test(String(j.name || "").trim());
const areaOf = (files) => Math.round(files.reduce((a, j) => a + (Number(j.m2) || 0), 0) * 100) / 100; // ripOrders.js ripArea bilan bir qoida
const byDay = (a, b) => String(a.at || a.date).localeCompare(String(b.at || b.date)) || String(a.id || "").localeCompare(String(b.id || ""));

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

// jobs — RIP Arxivdagi hamma ish; range — [dan, gacha]; held — /api/collect clients; open — hech kimga bog'lanmagan kirimlar.
// Akkaunt davrda puli yoki PRN'i bo'lsa chiqadi. Ishi to'liq ko'rinadi: boshqa oyda tushgan to'lovi va PRN'i ham.
export function accReport({ jobs = [], orders = [], transactions = [], leads = [], profiles = [], held = [], open = [], range, names = {} }) {
  const live = orders.filter((o) => o && !o.deletedAt), byId = new Map(live.map((o) => [String(o.id), o])), ix = clientIndex(live, leads, profiles), idx = splitIndex(live);
  const inP = (d) => !!day(d) && day(d) >= range[0] && day(d) <= range[1], upTo = (d) => !!day(d) && day(d) <= range[1];
  const accs = new Map();
  const at = (key, name, username) => {
    if (!accs.has(key)) {
      const chatId = key.startsWith("c:") ? key.slice(2) : null, x = (chatId && ix.info.get(chatId)) || {}, t = (chatId && names[chatId]) || {};
      accs.set(key, { key, chatId, name: x.name || "", tg: t.name || "", alt: "", username: x.username || String(t.username || "").replace(/^@/, ""), orders: [], files: [], pays: [] });
    }
    const a = accs.get(key); a.alt ||= name || ""; a.username ||= String(username || "").replace(/^@/, "");
    return a;
  };
  // PRN: buyurtmaga bog'langani — buyurtmaniki; akkauntga bog'langani — «buyurtmasi ochilmagan»; qolgani bog'lanmagan
  const filesOf = new Map(), noAcc = []; let skipped = 0;
  for (const j of [...jobs].sort(byDay)) {
    const o = j.link?.kind === "order" ? byId.get(String(j.link.orderId)) : null;
    if (!isWork(j) || (!o && !isPrn(j))) { if (inP(j.at)) skipped++; continue; }
    if (o) filesOf.set(String(o.id), [...(filesOf.get(String(o.id)) || []), j]);
    else if (j.link?.kind === "chat") { if (upTo(j.at)) at(`c:${j.link.chatId}`, j.link.client, j.link.username).files.push(j); }
    else if (j.link) { if (upTo(j.at)) at(ix.byName(j.link.client), j.link.client).files.push(j); }
    else if (inP(j.at)) noAcc.push(j);
  }
  for (const o of live) {
    const { key, guess } = ix.find(o), home = at(key, o.customer), files = filesOf.get(String(o.id)) || [], raw = new Map((o.payments || []).map((p) => [p?.id, p]));
    const all = payLines(o, idx).map((p) => ({ ...p, chatId: raw.get(p.id)?.chatId || null })), out = all.filter((p) => p.chatId && `c:${p.chatId}` !== key);
    // Buyurtma bir akkauntniki, puli boshqasidan: pul bir marta, to'lagan akkauntda sanaladi
    for (const p of out) at(`c:${p.chatId}`, o.customer).pays.push({ ...p, other: o.orderNumber || "boshqa buyurtma" });
    home.orders.push({ o, files, pays: all.filter((p) => !out.includes(p)), outside: out.filter((p) => !p.waiting).reduce((a, p) => a + num(p.amount), 0), guess: !!guess, payers: out.map((p) => `c:${p.chatId}`), active: inP(o.date) || files.some((j) => inP(j.at)) || all.some((p) => inP(p.date)) });
  }
  for (const c of held) for (const p of c.pays || []) if (upTo(p.date)) at(`c:${c.chatId}`, c.name, c.username).pays.push({ id: p.id, name: p.type === "karta" ? "Karta" : p.type === "bank" ? "Bank" : "Naqd", date: day(p.date), amount: num(p.amount), waiting: false, held: true });
  const shown = new Set();
  for (const a of accs.values()) {
    a.active = a.orders.some((x) => x.active) || a.files.some((j) => inP(j.at)) || a.pays.some((p) => inP(p.date));
    if (a.active) { shown.add(a.key); for (const x of a.orders) if (x.active) x.payers.forEach((k) => shown.add(k)); } // ko'rsatilgan ishning puli izsiz qolmasin
  }
  const accounts = [...accs.values()].filter((a) => shown.has(a.key)).map((a) => {
    const nth = nthInMonth(a.orders.map((x) => x.o), (o) => day(o.date));
    const list = a.orders.filter((x) => x.active).sort((x, y) => day(x.o.date).localeCompare(day(y.o.date)) || String(x.o.orderNumber || "").localeCompare(String(y.o.orderNumber || ""))).map((x) => {
      const m = orderMoney(x.o, { area: areaOf(x.files), transactions });
      return { order: x.o, number: x.o.orderNumber || "", label: orderLabel(x.o, x.files, { nth: nth[x.o.id] || 1, day: day(x.o.date) }), m, sum: m.sum, debt: orderDebt(x.o), paid: x.pays.reduce((s, p) => s + (p.waiting ? 0 : num(p.amount)), 0), outside: x.outside, pays: x.pays, files: x.files, guess: x.guess };
    });
    // Davrda yangi narsasi bo'lmagan eski ishlar ro'yxatga kirmaydi, lekin qarzi jim qolmaydi
    const oldDebt = a.orders.filter((x) => !x.active).reduce((s, x) => s + orderDebt(x.o), 0);
    if (a.files.length || a.pays.length) { const pays = [...a.pays].sort(byDay); list.push({ order: null, label: a.files.length || a.pays.some((p) => p.held) ? "Buyurtmasi ochilmagan" : "Boshqa akkaunt buyurtmasiga to'lagan", m: null, sum: 0, debt: 0, outside: 0, paid: pays.reduce((s, p) => s + (p.waiting ? 0 : num(p.amount)), 0), pays, files: a.files }); }
    const t = (k) => list.reduce((s, x) => s + (x[k] || 0), 0), files = list.flatMap((x) => x.files), money = a.pays.length > 0 || a.orders.some((x) => x.pays.length || x.payers.length), anyFile = a.files.length > 0 || a.orders.some((x) => x.files.length);
    return { key: a.key, chatId: a.chatId, name: a.name || a.tg || a.alt || "Noma'lum", username: a.username, list, sum: t("sum"), paid: t("paid"), debt: t("debt"), oldDebt, files, money, anyFile, inRange: list.flatMap((x) => x.pays).filter((p) => !p.waiting && inP(p.date)) };
  }).sort((a, b) => b.paid - a.paid || b.sum - a.sum || a.name.localeCompare(b.name) || a.key.localeCompare(b.key));
  const all = accounts.flatMap((a) => a.list), T = (k) => all.reduce((s, x) => s + (x[k] || 0), 0), ms = all.filter((x) => x.m).map((x) => x.m), S = (f) => ms.reduce((s, m) => s + f(m), 0);
  const noMoney = accounts.filter((a) => !a.money).map((a) => ({ ...a, files: a.files.filter((j) => inP(j.at)) })).filter((a) => a.files.length);
  const noPrn = accounts.filter((a) => !a.anyFile && a.inRange.length).map((a) => ({ ...a, pays: a.inRange }));
  return {
    range, accounts, noMoney, noAcc, noPrn, skipped,
    open: open && open.filter((p) => inP(p.date)).map((p) => ({ ...p, name: p.type === "karta" ? "Karta" : p.type === "bank" ? "Bank" : "Naqd" })),
    total: { sum: T("sum"), paid: T("paid"), debt: T("debt"), free: all.filter((x) => !x.order).reduce((s, x) => s + x.paid, 0), inRange: accounts.reduce((s, a) => s + a.inRange.reduce((q, p) => q + num(p.amount), 0), 0),
      // «Aniq» — print, material va kvadrati ma'lum ishlar; qolganining ayirmasi hali aniq emas
      print: S((m) => m.print), material: S((m) => m.material), brak: S((m) => m.brak), rest: S((m) => (m.done ? m.rest : 0)), open: S((m) => (m.done ? 0 : m.rest)) },
  };
}
