// wages.js — oylik, avans, bonus → xodim (tasdiqlangan chizma, 02.01.2027): naqd, karta, bank farqsiz, «Xodimlar» kategoriyasidagi rasxod.
// Maydon bitta — tx.employeeId: rasxod oynasi, kassa boti va «Bog'lash» shu yerga yozadi, shuning uchun jami hamma joyda bir xil.
import { LINES, txLine } from "./lines.js";
export const WAGE_CAT = "Xodimlar";
export const isWage = (t) => !!t && !t.deletedAt && (t.type || "chiqim") === "chiqim" && t.category === WAGE_CAT;
const OWN = ["UVIXPRINT", "UVONYX", "common"], same = (v) => String(v || "").toLowerCase().replace(/[‘’ʻʼ`´']/g, "");

// Oyna uchun ro'yxat: izohda ismi borlari tepada
export function wageStaff(employees, tx) {
  const note = same(tx?.note), words = note.split(/[^\p{L}\p{N}]+/u).filter(Boolean), act = (employees || []).filter((e) => e && e.name && !e.deletedAt), first = (e) => same(e.name).trim().split(/\s+/)[0];
  // To'liq ismi yozilgan yoki birinchi ismi yozilgan va shu ismli xodim bitta
  const named = (e) => { const f = first(e); return note.includes(same(e.name).trim()) || (f.length > 2 && words.some((w) => w === f || w === `${f}ga` || w === `${f}ning`) && act.filter((x) => first(x) === f).length === 1); };
  return act.map((e) => ({ ...e, named: named(e) })).sort((a, b) => b.named - a.named || String(a.name).localeCompare(String(b.name)));
}
// Xodimga yozish. Rasxod oynasidagi qoida: yo'nalish xodimnikiga o'tadi, pul esa o'z hamyonidan chiqqanicha qoladi (paidFrom)
export function setWorker(tx, emp, { by = "", at = new Date().toISOString(), lineById } = {}) {
  const x = { ...tx, editedBy: by, editedAt: at };
  if (!emp) { delete x.employeeId; if (x.wageLine0 !== undefined) { if (x.wageLine0) x.line = x.wageLine0; else delete x.line; delete x.wageLine0; } return x; }
  const was = txLine(tx, lineById);
  if (!LINES.includes(x.paidFrom)) x.paidFrom = LINES.includes(was) ? was : "UVIXPRINT";
  x.employeeId = emp.id;
  if (emp.role !== "admin" && OWN.includes(emp.line)) { if (x.wageLine0 === undefined) x.wageLine0 = tx.line || null; x.line = emp.line; }
  return x;
}
// Kimga qancha: qatorlar (pulRows) → xodimlar va belgilanmaganlari. Yig'indi doim qatorlar jamiga teng
export function wageGroups(rows, employees = []) {
  const by = new Map(), none = [];
  for (const r of rows) {
    if (!isWage(r.src)) continue;
    const id = r.src.employeeId; if (!id) { none.push(r); continue; }
    if (!by.has(id)) by.set(id, { id, name: employees.find((e) => e.id === id)?.name || "O'chirilgan xodim", sum: 0, kinds: {}, rows: [] });
    const g = by.get(id), k = r.src.subcategory || "Boshqa"; g.sum += r.amount; g.kinds[k] = (g.kinds[k] || 0) + r.amount; g.rows.push(r);
  }
  const list = [...by.values()].sort((a, b) => b.sum - a.sum || a.name.localeCompare(b.name));
  return { list, none, noneSum: none.reduce((a, r) => a + r.amount, 0), total: list.reduce((a, g) => a + g.sum, 0) + none.reduce((a, r) => a + r.amount, 0) };
}
