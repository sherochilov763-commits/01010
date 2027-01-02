// orderFacts.js — buyurtma kalendari uchun FAKTLAR (31.12.2026): qachon to'langan, chop etilgan, topshirilgan.
// Asosi — to'lov tushgan kun (faqat tasdiqlangani). To'lovsiz ish birinchi chop etilgan kunida, u ham bo'lmasa ochilgan kunida turadi.
import { payLines } from "./orderPays.js";
const isDay = (v) => /^\d{4}-\d{2}-\d{2}/.test(String(v || ""));
const day = (v) => (isDay(v) ? String(v).slice(0, 10) : "");
export const BY = [["pay", "To'lov tushgan kun"], ["print", "Chop etilgan kun"], ["open", "Buyurtma ochilgan kun"], ["due", "Topshirish kuni"]];
const localDay = (iso) => { const d = new Date(iso); return Number.isNaN(+d) ? "" : new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tashkent" }).format(d); };

export function orderFacts(o, rip = [], idx) {
  const pays = payLines(o, idx).map((p) => ({ ...p, date: day(p.date) })), by = new Map();
  for (const j of rip) { const d = day(j.at); if (d && !j.qayta && !j.brak && !j.namuna) by.set(d, (by.get(d) || 0) + 1); } // Qayta RIP, brak va namuna — ish emas
  const prints = [...by.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, n]) => ({ date, n }));
  const paid = pays.filter((p) => !p.waiting && p.date && p.amount > 0), waiting = pays.filter((p) => p.waiting);
  return { opened: day(o.date), pays, paid, waiting, free: !paid.length, prints, due: day([o.dueDate, o.print?.deadline, o.design?.deadline].find(isDay)), delivered: o.prodStage === "delivered" && (o.deliveredAt || o.prodAt) ? localDay(o.deliveredAt || o.prodAt) : "" };
}
export function factDays(f, by) {
  const u = (l) => [...new Set(l.filter(Boolean))];
  if (by === "print") return u(f.prints.map((p) => p.date));
  if (by === "open") return u([f.opened]);
  if (by === "due") return u([f.due]);
  return f.paid.length ? u(f.paid.map((p) => p.date)) : u([f.prints[0]?.date || f.opened]);
}
// rows: [{ o, f }] — kunning yozuvlari. in — faqat SHU kuni tushgan tasdiqlangan pul
export function dayMoney(rows, d) {
  const m = { in: 0, Karta: 0, Naqd: 0, Bank: 0, free: 0, freeSum: 0, sum: 0 };
  for (const { o, f } of rows) {
    m.sum += Number(o.agreementUzs) || 0;
    if (f.free) { m.free++; m.freeSum += Number(o.agreementUzs) || 0; }
    for (const p of f.paid) if (p.date === d) { m.in += p.amount; m[p.name] += p.amount; }
  }
  return m;
}
