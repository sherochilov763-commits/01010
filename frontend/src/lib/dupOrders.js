// dupOrders.js — o'xshash (ehtimol takroriy) buyurtmalar. Faqat ogohlantiradi, o'zi hech narsani o'chirmaydi.
import { custKey } from "./customers.js";
const DAY = 864e5;
const clean = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9а-яўқғҳ]+/gi, " ").trim();
const near = (a, b, days) => Math.abs(new Date(`${String(a).slice(0, 10)}T12:00:00`) - new Date(`${String(b).slice(0, 10)}T12:00:00`)) <= days * DAY;
const price = (o) => Math.round(Number(o?.agreementUzs) || 0);
// «Javohir xolst» va «Javohir oyna» — ismi bir xil: birinchi so'z teng (kamida 4 harf)
const first = (s) => clean(s).split(" ")[0] || "";
export function sameClient(a, b) {
  if (a.leadId && a.leadId === b.leadId) return true;
  const x = custKey(a.customer), y = custKey(b.customer);
  if (x && x === y) return true;
  const f = first(a.customer), g = first(b.customer);
  return f.length >= 4 && f === g;
}
// Yangi buyurtma ochishda: shu mijozda yaqin kunlarda xuddi shu narxli yoki xuddi shu nomli ish bormi
export function similarOrders(orders, x, days = 14) {
  const p = Math.round(Number(x.price) || 0), t = clean(x.title);
  if (!p && t.length < 3) return [];
  return (orders || []).filter((o) => o && !o.deletedAt && near(o.date, x.date, days) && sameClient(o, x) && ((p && price(o) === p) || (t.length >= 3 && clean(o.title || o.materialType) === t))).slice(0, 3);
}
// Bor buyurtmalar ichidan shubhalilari: [{ key, reason: "same"|"sum", orders }]
//   same — bir mijoz, bir narx, 3 kun ichida; sum — bittasining narxi o'sha mijozning boshqa ikki ishi yig'indisiga teng
export function dupGroups(orders, days = 3) {
  const list = (orders || []).filter((o) => o && !o.deletedAt && price(o) > 0 && o.date).sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
  const ok = (a, b) => (a.notDup || []).includes(b.id) || (b.notDup || []).includes(a.id);
  const out = [], used = new Set();
  list.forEach((a, i) => {
    const pool = [];
    for (let j = i + 1; j < list.length && near(a.date, list[j].date, days); j++) if (sameClient(a, list[j]) && !ok(a, list[j])) pool.push(list[j]);
    if (used.has(a.id)) return;
    const same = pool.filter((b) => price(b) === price(a) && !used.has(b.id));
    if (same.length) { const g = [a, ...same]; g.forEach((o) => used.add(o.id)); out.push({ key: g.map((o) => o.id).join("+"), reason: "same", orders: g }); }
  });
  for (const a of list) {
    if (used.has(a.id)) continue;
    const pool = list.filter((b) => b.id !== a.id && !used.has(b.id) && price(b) < price(a) && near(a.date, b.date, days) && sameClient(a, b) && !ok(a, b)).slice(0, 12);
    let hit = null;
    for (let x = 0; x < pool.length && !hit; x++) for (let y = x + 1; y < pool.length && !hit; y++) if (price(pool[x]) + price(pool[y]) === price(a)) hit = [a, pool[x], pool[y]];
    if (hit) { hit.forEach((o) => used.add(o.id)); out.push({ key: hit.map((o) => o.id).join("+"), reason: "sum", orders: hit }); }
  }
  return out;
}
